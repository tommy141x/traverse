import { defineHandler } from "void";
import { db, eq, sql } from "void/db";
import { requests, labels, requestLabels, settings } from "@schema";
import { requireAdmin } from "@routes/auth";
import {
	createGiteaIssue,
	updateGiteaIssue,
	syncGiteaIssueLabels,
	buildGiteaIssueBody,
	type GiteaConfig,
} from "@routes/gitea";
import { logActivity } from "@routes/activity";

async function loadGiteaConfig(): Promise<GiteaConfig | null> {
	const [row] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	if (!row) return null;
	try {
		const s = JSON.parse(row.value) as Record<string, unknown>;
		const g = s.gitea as Record<string, unknown> | null;
		if (!g?.enabled || !g.baseUrl || !g.token || !g.owner || !g.repo) return null;
		return {
			baseUrl: String(g.baseUrl),
			token: String(g.token),
			owner: String(g.owner),
			repo: String(g.repo),
		};
	} catch { return null; }
}

export const POST = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const action = body.action;
	if (!["push", "sync-labels", "close", "reopen", "unlink"].includes(String(action))) {
		return c.json({ error: "Invalid action" }, 400);
	}

	// Fetch the full request
	const [req] = (await db.all(sql`
		SELECT r.id, r.title, r.description, r.type, r.product, r.status,
		       r.gitea_issue_id as giteaIssueId,
		       r.gitea_issue_number as giteaIssueNumber,
		       r.gitea_issue_url as giteaIssueUrl,
		       u.name as submitterName
		FROM requests r
		LEFT JOIN "user" u ON u.id = r.user_id
		WHERE r.id = ${id} LIMIT 1
	`)) as {
		id: number; title: string; description: string; type: string; product: string; status: string;
		giteaIssueId: number | null; giteaIssueNumber: number | null; giteaIssueUrl: string | null;
		submitterName: string | null;
	}[];
	if (!req) return c.json({ error: "Not found" }, 404);

	const gitea = await loadGiteaConfig();
	if (!gitea) return c.json({ error: "Gitea integration not configured" }, 400);

	const adminUser = admin as { id: string; name?: string };
	const baseUrl = new URL(c.req.url).origin;
	const requestUrl = `${baseUrl}/requests/${id}`;

	if (action === "unlink") {
		await db.run(sql`
			UPDATE requests SET gitea_issue_id = NULL, gitea_issue_number = NULL, gitea_issue_url = NULL,
			updated_at = (datetime('now')) WHERE id = ${id}
		`);
		await logActivity(id, adminUser.id, "gitea_issue_updated", { action: "unlinked" });
		return { ok: true };
	}

	if (action === "push") {
		// Fetch current labels for this request
		const currentLabels = await db
			.select({ name: labels.name, color: labels.color })
			.from(requestLabels)
			.innerJoin(labels, eq(labels.id, requestLabels.labelId))
			.where(eq(requestLabels.requestId, id));

		const issueBody = buildGiteaIssueBody({
			id, type: req.type, product: req.product,
			description: req.description, requestUrl,
			submitterName: req.submitterName ?? "Unknown",
		});

		if (!req.giteaIssueNumber) {
			// Create new issue
			const issue = await createGiteaIssue(gitea, { title: req.title, body: issueBody });
			await db.run(sql`
				UPDATE requests SET
					gitea_issue_id = ${issue.id},
					gitea_issue_number = ${issue.number},
					gitea_issue_url = ${issue.html_url},
					updated_at = (datetime('now'))
				WHERE id = ${id}
			`);
			if (currentLabels.length > 0) {
				await syncGiteaIssueLabels(gitea, issue.number, currentLabels).catch(() => {});
			}
			await logActivity(id, adminUser.id, "gitea_issue_created", {
				issueNumber: issue.number,
				issueUrl: issue.html_url,
			});
			return { ok: true, issueNumber: issue.number, issueUrl: issue.html_url };
		} else {
			// Update existing issue
			await updateGiteaIssue(gitea, req.giteaIssueNumber, { title: req.title, body: issueBody });
			if (currentLabels.length > 0) {
				await syncGiteaIssueLabels(gitea, req.giteaIssueNumber, currentLabels).catch(() => {});
			}
			await logActivity(id, adminUser.id, "gitea_issue_updated", {
				issueNumber: req.giteaIssueNumber,
				action: "pushed",
			});
			return { ok: true, issueNumber: req.giteaIssueNumber, issueUrl: req.giteaIssueUrl };
		}
	}

	if (action === "sync-labels") {
		if (!req.giteaIssueNumber) return c.json({ error: "No Gitea issue linked" }, 400);
		const currentLabels = await db
			.select({ name: labels.name, color: labels.color })
			.from(requestLabels)
			.innerJoin(labels, eq(labels.id, requestLabels.labelId))
			.where(eq(requestLabels.requestId, id));
		await syncGiteaIssueLabels(gitea, req.giteaIssueNumber, currentLabels);
		await logActivity(id, adminUser.id, "gitea_labels_synced", {
			issueNumber: req.giteaIssueNumber,
			labelCount: currentLabels.length,
		});
		return { ok: true };
	}

	if (action === "close") {
		if (!req.giteaIssueNumber) return c.json({ error: "No Gitea issue linked" }, 400);
		await updateGiteaIssue(gitea, req.giteaIssueNumber, { state: "closed" });
		await logActivity(id, adminUser.id, "gitea_issue_closed", {
			issueNumber: req.giteaIssueNumber,
			triggeredBy: "admin",
		});
		return { ok: true };
	}

	if (action === "reopen") {
		if (!req.giteaIssueNumber) return c.json({ error: "No Gitea issue linked" }, 400);
		await updateGiteaIssue(gitea, req.giteaIssueNumber, { state: "open" });
		await logActivity(id, adminUser.id, "gitea_issue_reopened", {
			issueNumber: req.giteaIssueNumber,
			triggeredBy: "admin",
		});
		return { ok: true };
	}

	return { ok: true };
});
