import { defineHandler } from "void";
import { db, eq } from "void/db";
import { settings } from "@schema";
import { requireAdmin } from "@routes/auth";
import { createGiteaWebhook, deleteGiteaWebhook, type GiteaConfig } from "@routes/gitea";

async function loadGiteaSettings(): Promise<{
	raw: Record<string, unknown>;
	config: GiteaConfig;
	webhookSecret: string;
	webhookId: number | null;
} | null> {
	const [row] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	if (!row) return null;
	try {
		const raw = JSON.parse(row.value) as Record<string, unknown>;
		const g = raw.gitea as Record<string, unknown> | null;
		if (!g?.enabled || !g.baseUrl || !g.token || !g.owner || !g.repo) return null;
		return {
			raw,
			config: {
				baseUrl: String(g.baseUrl),
				token: String(g.token),
				owner: String(g.owner),
				repo: String(g.repo),
			},
			webhookSecret: String(g.webhookSecret ?? ""),
			webhookId: typeof g.webhookId === "number" ? g.webhookId : null,
		};
	} catch { return null; }
}

async function saveWebhookId(raw: Record<string, unknown>, webhookId: number | null) {
	const updated = {
		...raw,
		gitea: { ...(raw.gitea as Record<string, unknown>), webhookId },
	};
	await db.update(settings).set({ value: JSON.stringify(updated) }).where(eq(settings.key, "app"));
}

export const POST = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const loaded = await loadGiteaSettings();
	if (!loaded) return c.json({ error: "Gitea integration not configured or disabled" }, 400);
	if (!loaded.webhookSecret) return c.json({ error: "webhookSecret is required to register a webhook" }, 400);

	// If already registered, delete old one first
	if (loaded.webhookId) {
		await deleteGiteaWebhook(loaded.config, loaded.webhookId).catch(() => {});
	}

	const targetUrl = `${new URL(c.req.url).origin}/api/webhooks/gitea`;
	const hook = await createGiteaWebhook(loaded.config, targetUrl, loaded.webhookSecret);

	await saveWebhookId(loaded.raw, hook.id);
	return { ok: true, webhookId: hook.id, targetUrl };
});

export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const loaded = await loadGiteaSettings();
	if (!loaded) return c.json({ error: "Gitea integration not configured" }, 400);
	if (!loaded.webhookId) return c.json({ error: "No webhook registered" }, 400);

	await deleteGiteaWebhook(loaded.config, loaded.webhookId);
	await saveWebhookId(loaded.raw, null);
	return { ok: true };
});
