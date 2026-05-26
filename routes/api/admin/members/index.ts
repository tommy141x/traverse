import { defineHandler } from "void";
import { db, sql } from "void/db";
import { requireAdmin } from "@routes/auth";
import { getOrCreateWorkspaceOrg } from "@routes/workspace";

export const GET = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const orgId = await getOrCreateWorkspaceOrg();

	const members = await db.all(sql`
		SELECT
			m.id,
			m.userId,
			m.role,
			m.createdAt,
			u.name,
			u.email,
			u.image
		FROM member m
		LEFT JOIN "user" u ON u.id = m.userId
		WHERE m.organizationId = ${orgId}
		ORDER BY m.createdAt ASC
	`) as Array<{
		id: string;
		userId: string;
		role: string;
		createdAt: number;
		name: string;
		email: string;
		image: string | null;
	}>;

	return members;
});
