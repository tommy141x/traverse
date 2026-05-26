import { defineHandler } from "void";
import { db, sql } from "void/db";
import { getUser, requireAuth } from "void/auth";

// GET — get invitation details (public, no auth needed)
export const GET = defineHandler(async (c) => {
	const invId = c.req.param("id");

	const [inv] = (await db.all(sql`
		SELECT
			i.id,
			i.email,
			i.role,
			i.status,
			i.expiresAt,
			u.name AS inviterName,
			o.name AS orgName
		FROM invitation i
		LEFT JOIN "user" u ON u.id = i.inviterId
		LEFT JOIN organization o ON o.id = i.organizationId
		WHERE i.id = ${invId}
		LIMIT 1
	`)) as Array<{
		id: string;
		email: string;
		role: string;
		status: string;
		expiresAt: number;
		inviterName: string;
		orgName: string;
	}>;

	if (!inv) return c.json({ error: "Invitation not found" }, 404);

	const expired = Date.now() > inv.expiresAt;
	return { ...inv, expired };
});

// POST — accept the invitation
export const POST = defineHandler(async (c) => {
	const user = requireAuth(c);
	const invId = c.req.param("id");

	const [inv] = (await db.all(sql`
		SELECT id, organizationId, email, role, status, expiresAt
		FROM invitation
		WHERE id = ${invId}
		LIMIT 1
	`)) as Array<{
		id: string;
		organizationId: string;
		email: string;
		role: string;
		status: string;
		expiresAt: number;
	}>;

	if (!inv) return c.json({ error: "Invitation not found" }, 404);
	if (inv.status !== "pending") return c.json({ error: "Invitation is no longer valid" }, 400);
	if (Date.now() > inv.expiresAt) return c.json({ error: "Invitation has expired" }, 400);

	// Check user isn't already a member
	const [existing] = (await db.all(sql`
		SELECT id FROM member
		WHERE organizationId = ${inv.organizationId} AND userId = ${(user as { id: string }).id}
		LIMIT 1
	`)) as { id: string }[];

	if (!existing) {
		const memberId = crypto.randomUUID();
		await db.run(sql`
			INSERT INTO member (id, organizationId, userId, role, createdAt)
			VALUES (${memberId}, ${inv.organizationId}, ${(user as { id: string }).id}, ${inv.role}, ${Date.now()})
		`);
	}

	await db.run(sql`UPDATE invitation SET status = 'accepted' WHERE id = ${invId}`);
	return { ok: true };
});
