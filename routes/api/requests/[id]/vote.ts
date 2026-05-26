import { defineHandler } from "void";
import { db, and, eq } from "void/db";
import { requireAuth } from "void/auth";
import { requests, votes } from "@schema";

export const POST = defineHandler(async (c) => {
	const user = requireAuth(c);
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const [exists] = await db.select({ id: requests.id }).from(requests).where(eq(requests.id, id)).limit(1);
	if (!exists) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const value = body.value;
	if (value !== 1 && value !== -1) return c.json({ error: "Value must be 1 or -1" }, 400);

	await db
		.insert(votes)
		.values({ requestId: id, userId: user.id, value })
		.onConflictDoUpdate({
			target: [votes.requestId, votes.userId],
			set: { value },
		});

	return { ok: true };
});

export const DELETE = defineHandler(async (c) => {
	const user = requireAuth(c);
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	await db
		.delete(votes)
		.where(and(eq(votes.requestId, id), eq(votes.userId, user.id)));

	return { ok: true };
});
