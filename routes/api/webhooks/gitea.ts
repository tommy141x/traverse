import { defineHandler } from "void";
import { db, eq, sql } from "void/db";
import { requests, settings, projectKanbanColumns } from "@schema";
import { verifyGiteaSignature } from "@routes/gitea";
import { logActivity } from "@routes/activity";

export const POST = defineHandler(async (c) => {
	// 1. Read raw body as text — required for signature verification
	const rawBody = await c.req.text();

	// 2. Get gitea settings from DB
	const [settingsRow] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	if (!settingsRow) return c.json({ ok: true });
	let appSettings: Record<string, unknown>;
	try { appSettings = JSON.parse(settingsRow.value); } catch { return c.json({ ok: true }); }
	const gitea = appSettings.gitea as Record<string, unknown> | null;
	if (!gitea?.enabled || !gitea.webhookSecret) return c.json({ ok: true });

	// 3. Verify signature
	const sig = c.req.header("X-Gitea-Signature") ?? "";
	const valid = await verifyGiteaSignature(String(gitea.webhookSecret), rawBody, sig);
	if (!valid) return c.json({ error: "Invalid signature" }, 401);

	// 4. Parse event type
	const event = c.req.header("X-Gitea-Event") ?? "";
	let payload: Record<string, unknown>;
	try { payload = JSON.parse(rawBody); } catch { return c.json({ ok: true }); }

	// 5. Handle `issues` event
	if (event === "issues") {
		const action = String(payload.action ?? "");
		const issue = payload.issue as Record<string, unknown> | null;
		if (!issue) return c.json({ ok: true });
		const issueNumber = Number(issue.number);
		if (!issueNumber) return c.json({ ok: true });

		// Find matching request
		const [req] = (await db.all(sql`
			SELECT id, status, kanban_status as kanbanStatus, project_id as projectId
			FROM requests WHERE gitea_issue_number = ${issueNumber} LIMIT 1
		`)) as { id: number; status: string; kanbanStatus: string | null; projectId: number | null }[];
		if (!req) return c.json({ ok: true });

		const SYSTEM_USER = "system";

		if (action === "closed") {
			// Find the first isDone kanban column for this request's project and update kanbanStatus
			// Only update if not already in a done state
			let newKanbanStatus: string | null = null;
			if (req.projectId) {
				const [doneCol] = (await db.all(sql`
					SELECT value FROM project_kanban_columns
					WHERE project_id = ${req.projectId} AND is_done = 1
					ORDER BY position ASC LIMIT 1
				`)) as { value: string }[];
				if (doneCol) newKanbanStatus = doneCol.value;
			}

			if (newKanbanStatus && req.kanbanStatus !== newKanbanStatus) {
				await db.update(requests).set({ kanbanStatus: newKanbanStatus, updatedAt: sql`(datetime('now'))` }).where(eq(requests.id, req.id));
			}
			await logActivity(req.id, SYSTEM_USER, "gitea_issue_closed", {
				issueNumber,
				action,
				giteaUrl: String(issue.html_url ?? ""),
			});
		} else if (action === "reopened") {
			await logActivity(req.id, SYSTEM_USER, "gitea_issue_reopened", {
				issueNumber,
				action,
				giteaUrl: String(issue.html_url ?? ""),
			});
		} else {
			// edited, labeled, unlabeled, etc. — just log
			await logActivity(req.id, SYSTEM_USER, "gitea_webhook_received", {
				issueNumber,
				action,
			});
		}
	}

	// 6. Handle `issue_comment` event
	else if (event === "issue_comment") {
		const action = String(payload.action ?? "");
		const issue = payload.issue as Record<string, unknown> | null;
		const comment = payload.comment as Record<string, unknown> | null;
		if (!issue || !comment || action !== "created") return c.json({ ok: true });
		const issueNumber = Number(issue.number);
		if (!issueNumber) return c.json({ ok: true });

		const [req] = (await db.all(sql`
			SELECT id FROM requests WHERE gitea_issue_number = ${issueNumber} LIMIT 1
		`)) as { id: number }[];
		if (!req) return c.json({ ok: true });

		const commenter = payload.sender as Record<string, unknown> | null;
		const commentBody = String(comment.body ?? "").slice(0, 500);
		const commentUrl = String(comment.html_url ?? "");

		await logActivity(req.id, "system", "gitea_webhook_received", {
			issueNumber,
			action: "comment_created",
			commenter: String(commenter?.login ?? "unknown"),
			commentExcerpt: commentBody,
			commentUrl,
		});
	}

	// 7. Always return 200 to Gitea
	return c.json({ ok: true });
});
