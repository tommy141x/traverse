import { defineHandler } from "void";
import { db, eq } from "void/db";
import { labels } from "@schema";
import { requireAdmin } from "@routes/auth";

export const PATCH = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const update: Partial<{ name: string; color: string }> = {};
	if (typeof body.name === "string" && body.name.trim()) update.name = body.name.trim();
	if (typeof body.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color)) update.color = body.color;
	if (!Object.keys(update).length) return c.json({ error: "Nothing to update" }, 400);

	await db.update(labels).set(update).where(eq(labels.id, id));
	return { ok: true };
});

export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	await db.delete(labels).where(eq(labels.id, id));
	return { ok: true };
});
