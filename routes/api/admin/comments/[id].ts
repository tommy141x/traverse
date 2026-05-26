import { defineHandler } from "void";
import { db, eq } from "void/db";
import { comments } from "@schema";
import { requireAdmin } from "@routes/auth";

export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	await db.delete(comments).where(eq(comments.id, id));
	return { ok: true };
});
