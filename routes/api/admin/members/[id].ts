import { defineHandler } from "void";
import { db, sql } from "void/db";
import { requireAdmin } from "@routes/auth";

export const PATCH = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const memberId = c.req.param("id");
	const body = await c.req.json() as Record<string, unknown>;
	const role = body.role;

	if (typeof role !== "string" || !["owner", "admin", "member"].includes(role)) {
		return c.json({ error: "Invalid role — must be owner, admin, or member" }, 400);
	}

	// Fetch the target member's current role and org
	const [target] = (await db.all(sql`
		SELECT id, organizationId, role FROM member WHERE id = ${memberId}
	`)) as { id: string; organizationId: string; role: string }[];

	if (!target) return c.json({ error: "Member not found" }, 404);

	// If demoting from admin/owner, ensure at least one other admin/owner remains
	if (!["owner", "admin"].includes(role) && ["owner", "admin"].includes(target.role)) {
		const [countRow] = (await db.all(sql`
			SELECT count(*) as n FROM member
			WHERE organizationId = ${target.organizationId}
			AND role IN ('owner', 'admin')
			AND id != ${memberId}
		`)) as { n: number }[];
		if ((countRow?.n ?? 0) === 0) {
			return c.json({ error: "Cannot demote the last admin — promote another member first" }, 400);
		}
	}

	await db.run(sql`UPDATE member SET role = ${role} WHERE id = ${memberId}`);
	return { ok: true };
});

export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const memberId = c.req.param("id");

	// Fetch the target member
	const [target] = (await db.all(sql`
		SELECT id, organizationId, role FROM member WHERE id = ${memberId}
	`)) as { id: string; organizationId: string; role: string }[];

	if (!target) return c.json({ error: "Member not found" }, 404);

	// If this member is an admin/owner, ensure at least one other admin/owner remains
	if (["owner", "admin"].includes(target.role)) {
		const [countRow] = (await db.all(sql`
			SELECT count(*) as n FROM member
			WHERE organizationId = ${target.organizationId}
			AND role IN ('owner', 'admin')
			AND id != ${memberId}
		`)) as { n: number }[];
		if ((countRow?.n ?? 0) === 0) {
			return c.json({ error: "Cannot remove the last admin — promote another member first" }, 400);
		}
	}

	await db.run(sql`DELETE FROM member WHERE id = ${memberId}`);
	return { ok: true };
});
