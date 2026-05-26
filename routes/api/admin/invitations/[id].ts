import { defineHandler } from "void";
import { db, sql } from "void/db";
import { requireAdmin } from "@routes/auth";

export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const invId = c.req.param("id");
	await db.run(sql`UPDATE invitation SET status = 'cancelled' WHERE id = ${invId}`);
	return { ok: true };
});
