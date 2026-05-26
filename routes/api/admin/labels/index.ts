import { defineHandler } from "void";
import { db } from "void/db";
import { labels } from "@schema";
import { requireAdmin } from "@routes/auth";

export const GET = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);
	return db.select().from(labels).orderBy(labels.name);
});

export const POST = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const body = await c.req.json() as Record<string, unknown>;
	const name = typeof body.name === "string" ? body.name.trim() : "";
	const color = typeof body.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color)
		? body.color
		: "#6366f1";

	if (!name || name.length > 50) return c.json({ error: "Name must be 1–50 characters" }, 400);

	const [created] = await db.insert(labels).values({ name, color }).returning({ id: labels.id });
	return { id: created.id };
});
