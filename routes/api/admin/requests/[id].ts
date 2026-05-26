import { defineHandler } from "void";
import { db, eq, sql } from "void/db";
import { requests, labels, requestLabels } from "@schema";
import { logActivity } from "@routes/activity";
import { sendSmtpEmail, statusChangeEmailHtml } from "@routes/email";
import { sendDiscordWebhook, statusChangeEmbed } from "@routes/discord";
import { settings } from "@schema";
import { requireAdmin } from "@routes/auth";
import {
	createGiteaIssue,
	updateGiteaIssue,
	syncGiteaIssueLabels,
	buildGiteaIssueBody,
	type GiteaConfig,
} from "@routes/gitea";

async function getAppSettings() {
	const [row] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	if (!row) return null;
	try { return JSON.parse(row.value) as Record<string, unknown>; } catch { return null; }
}

export const PATCH = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const [existing] = await db
		.select({
			status: requests.status,
			kanbanStatus: requests.kanbanStatus,
			priority: requests.priority,
			type: requests.type,
			product: requests.product,
			assigneeId: requests.assigneeId,
			userId: requests.userId,
			title: requests.title,
			description: requests.description,
			giteaIssueId: requests.giteaIssueId,
			giteaIssueNumber: requests.giteaIssueNumber,
			giteaIssueUrl: requests.giteaIssueUrl,
		})
		.from(requests)
		.where(eq(requests.id, id))
		.limit(1);

	if (!existing) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;

	const update: Partial<{
		status: "open" | "accepted" | "denied" | "already_exists";
		type: "feature" | "idea" | "bug";
		product: string;
		kanbanStatus: string;
		priority: "low" | "medium" | "high";
		assigneeId: string | null;
		projectId: number | null;
	}> = {};

	if (typeof body.status === "string" && ["open", "accepted", "denied", "already_exists"].includes(body.status))
		update.status = body.status as typeof update.status;
	if (typeof body.type === "string" && ["feature", "idea", "bug"].includes(body.type))
		update.type = body.type as typeof update.type;
	if (typeof body.product === "string" && body.product.trim())
		update.product = body.product.trim();
	if (typeof body.kanbanStatus === "string" && body.kanbanStatus.trim())
		update.kanbanStatus = body.kanbanStatus.trim();
	if (typeof body.priority === "string" && ["low", "medium", "high"].includes(body.priority))
		update.priority = body.priority as typeof update.priority;
	if ("assigneeId" in body)
		update.assigneeId = typeof body.assigneeId === "string" ? body.assigneeId : null;
	if ("projectId" in body)
		update.projectId = typeof body.projectId === "number" ? body.projectId : null;

	if (!Object.keys(update).length) return c.json({ error: "Nothing to update" }, 400);

	// Auto-place in backlog when accepting
	if (update.status === "accepted" && !update.kanbanStatus && !existing.kanbanStatus) {
		update.kanbanStatus = "backlog";
	}

	await db.update(requests).set({
		...update,
		updatedAt: sql`(datetime('now'))`,
	}).where(eq(requests.id, id));

	const adminUser = admin as { id: string; name?: string };

	// Activity log each change
	if (update.status && update.status !== existing.status) {
		await logActivity(id, adminUser.id, "status_change", {
			from: existing.status,
			to: update.status,
		});
	}
	if (update.kanbanStatus && update.kanbanStatus !== existing.kanbanStatus) {
		await logActivity(id, adminUser.id, "kanban_change", {
			from: existing.kanbanStatus,
			to: update.kanbanStatus,
		});
	}
	if (update.priority && update.priority !== existing.priority) {
		await logActivity(id, adminUser.id, "priority_change", {
			from: existing.priority,
			to: update.priority,
		});
	}
	if (update.type && update.type !== existing.type) {
		await logActivity(id, adminUser.id, "type_change", { from: existing.type, to: update.type });
	}
	if (update.product && update.product !== existing.product) {
		await logActivity(id, adminUser.id, "product_change", { from: existing.product, to: update.product });
	}
	if ("assigneeId" in update && update.assigneeId !== existing.assigneeId) {
		await logActivity(id, adminUser.id, update.assigneeId ? "assigned" : "unassigned", {
			assigneeId: update.assigneeId,
		});
	}

	// Notifications when status changes
	if (update.status && update.status !== existing.status) {
		const appSettings = await getAppSettings();
		if (appSettings) {
			const baseUrl = new URL(c.req.url).origin;
			const requestUrl = `${baseUrl}/requests/${id}`;
			const orgName = String(appSettings.orgName ?? "Traverse");

			// Discord webhook
			const discord = appSettings.discord as Record<string, unknown> | null;
			if (discord?.enabled && typeof discord.webhookUrl === "string") {
				const events = discord.events as Record<string, unknown> | null;
				if (events?.statusChange) {
					sendDiscordWebhook(discord.webhookUrl, [
						statusChangeEmbed({
							id,
							title: existing.title,
							oldStatus: existing.status,
							newStatus: update.status,
							changedBy: adminUser.name ?? "Admin",
							baseUrl,
						}),
					]).catch(() => { /* non-blocking */ });
				}
			}

			// Email notification to request author
			const email = appSettings.email as Record<string, unknown> | null;
			if (email?.enabled && email.host && email.user && email.pass && email.fromEmail) {
				// Get author email
				const [authorRow] = (await db.all(sql`
					SELECT u.email FROM requests r
					JOIN "user" u ON u.id = r.user_id
					WHERE r.id = ${id} LIMIT 1
				`)) as { email: string }[];

				if (authorRow?.email) {
					const { html, text } = statusChangeEmailHtml({
						orgName,
						requestTitle: existing.title,
						newStatus: update.status,
						requestUrl,
					});
					sendSmtpEmail(
						{
							host: String(email.host),
							port: Number(email.port ?? 587),
							secure: Boolean(email.secure),
							user: String(email.user),
							pass: String(email.pass),
							fromEmail: String(email.fromEmail),
							fromName: String(email.fromName ?? orgName),
						},
						authorRow.email,
						`Your request status has been updated — ${orgName}`,
						html,
						text,
					).catch(() => { /* non-blocking */ });
				}
			}

			// Gitea integration
			const gitea = appSettings.gitea as Record<string, unknown> | null;
			if (gitea?.enabled && gitea.token && gitea.baseUrl && gitea.owner && gitea.repo) {
				const giteaCfg: GiteaConfig = {
					baseUrl: String(gitea.baseUrl),
					token: String(gitea.token),
					owner: String(gitea.owner),
					repo: String(gitea.repo),
				};
				const newStatus = update.status!;

				// accepted → create issue if autoCreate and not yet linked
				if (newStatus === "accepted" && gitea.autoCreate && !existing.giteaIssueNumber) {
					(async () => {
						try {
							const issueBody = buildGiteaIssueBody({
								id,
								type: existing.type,
								product: existing.product,
								description: (existing as Record<string, unknown>).description as string ?? "",
								requestUrl,
								submitterName: "a user",
							});
							const issue = await createGiteaIssue(giteaCfg, {
								title: existing.title,
								body: issueBody,
							});
							await db.run(sql`
								UPDATE requests SET
									gitea_issue_id = ${issue.id},
									gitea_issue_number = ${issue.number},
									gitea_issue_url = ${issue.html_url},
									updated_at = (datetime('now'))
								WHERE id = ${id}
							`);
							// Sync labels
							const reqLabels = await db
								.select({ name: labels.name, color: labels.color })
								.from(requestLabels)
								.innerJoin(labels, eq(labels.id, requestLabels.labelId))
								.where(eq(requestLabels.requestId, id));
							if (reqLabels.length > 0) {
								await syncGiteaIssueLabels(giteaCfg, issue.number, reqLabels).catch(() => {});
							}
							await logActivity(id, adminUser.id, "gitea_issue_created", {
								issueNumber: issue.number,
								issueUrl: issue.html_url,
							});
						} catch (err) {
							console.error("Gitea issue creation failed:", err);
						}
					})();
				}

				// denied/already_exists → close issue
				const isClosingStatus = newStatus === "denied" || newStatus === "already_exists";
				if (isClosingStatus && gitea.closeOnDenied && existing.giteaIssueNumber) {
					updateGiteaIssue(giteaCfg, existing.giteaIssueNumber, { state: "closed" })
						.then(() => logActivity(id, adminUser.id, "gitea_issue_closed", {
							issueNumber: existing.giteaIssueNumber,
							reason: newStatus,
						}))
						.catch(() => {});
				}

				// open/accepted (from closed state) → reopen issue
				const isReopeningStatus = newStatus === "open" || newStatus === "accepted";
				const wasClosedStatus = existing.status === "denied" || existing.status === "already_exists";
				if (isReopeningStatus && wasClosedStatus && gitea.reopenOnReopen && existing.giteaIssueNumber) {
					updateGiteaIssue(giteaCfg, existing.giteaIssueNumber, { state: "open" })
						.then(() => logActivity(id, adminUser.id, "gitea_issue_reopened", {
							issueNumber: existing.giteaIssueNumber,
						}))
						.catch(() => {});
				}
			}
		}
	}

	return { ok: true };
});

export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	await db.delete(requests).where(eq(requests.id, id));
	return { ok: true };
});

// PUT /api/admin/requests/:id/labels — set labels for a request
export const PUT = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const labelIds = body.labelIds;
	if (!Array.isArray(labelIds)) return c.json({ error: "labelIds array required" }, 400);

	const validNewIds = labelIds.filter(l => typeof l === "number") as number[];

	// Fetch existing labels before replacement (for activity diff)
	const existingAssignments = await db
		.select({ labelId: requestLabels.labelId, name: labels.name })
		.from(requestLabels)
		.innerJoin(labels, eq(labels.id, requestLabels.labelId))
		.where(eq(requestLabels.requestId, id));

	const existingIds = new Set(existingAssignments.map(l => l.labelId));
	const newIds = new Set(validNewIds);

	// Replace labels
	await db.delete(requestLabels).where(eq(requestLabels.requestId, id));
	if (validNewIds.length > 0) {
		await db.insert(requestLabels).values(
			validNewIds.map(l => ({ requestId: id, labelId: l })),
		);
	}

	const adminId = (admin as { id: string }).id;

	// Log removals
	for (const l of existingAssignments) {
		if (!newIds.has(l.labelId)) {
			await logActivity(id, adminId, "label_removed", { labelId: l.labelId, labelName: l.name });
		}
	}

	// Log additions — fetch names for newly added labels
	const addedIds = validNewIds.filter(l => !existingIds.has(l));
	for (const labelId of addedIds) {
		const [label] = await db
			.select({ name: labels.name })
			.from(labels)
			.where(eq(labels.id, labelId))
			.limit(1);
		if (label) {
			await logActivity(id, adminId, "label_added", { labelId, labelName: label.name });
		}
	}

	// Sync labels to Gitea if linked
	const [reqForGitea] = (await db.all(sql`
		SELECT gitea_issue_number as giteaIssueNumber FROM requests WHERE id = ${id} LIMIT 1
	`)) as { giteaIssueNumber: number | null }[];

	if (reqForGitea?.giteaIssueNumber) {
		const [settingsRow] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
		if (settingsRow) {
			try {
				const appSettings = JSON.parse(settingsRow.value) as Record<string, unknown>;
				const gitea = appSettings.gitea as Record<string, unknown> | null;
				if (gitea?.enabled && gitea.syncLabels && gitea.token && gitea.baseUrl && gitea.owner && gitea.repo) {
					const giteaCfg: GiteaConfig = {
						baseUrl: String(gitea.baseUrl),
						token: String(gitea.token),
						owner: String(gitea.owner),
						repo: String(gitea.repo),
					};
					// Get current labels after replacement
					const newLabelList = await db
						.select({ name: labels.name, color: labels.color })
						.from(requestLabels)
						.innerJoin(labels, eq(labels.id, requestLabels.labelId))
						.where(eq(requestLabels.requestId, id));
					syncGiteaIssueLabels(giteaCfg, reqForGitea.giteaIssueNumber, newLabelList)
						.then(() => logActivity(id, adminId, "gitea_labels_synced", {
							issueNumber: reqForGitea.giteaIssueNumber,
							labelCount: newLabelList.length,
						}))
						.catch(() => {});
				}
			} catch { /* ignore */ }
		}
	}

	return { ok: true };
});
