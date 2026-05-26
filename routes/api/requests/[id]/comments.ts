import { defineHandler } from "void";
import { db, eq, sql } from "void/db";
import { requireAuth, getUser } from "void/auth";
import { comments, requests } from "@schema";
import { logActivity } from "@routes/activity";

export const POST = defineHandler(async (c) => {
	const user = requireAuth(c);
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const [exists] = await db.select({ id: requests.id }).from(requests).where(eq(requests.id, id)).limit(1);
	if (!exists) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const text = typeof body.body === "string" ? body.body.trim() : "";
	if (!text || text.length < 1 || text.length > 2000)
		return c.json({ error: "Comment must be 1–2000 characters" }, 400);

	const isAdmin = (user as { role?: string }).role === "admin";
	const isInternal = isAdmin && body.isInternal === true;

	const [created] = await db
		.insert(comments)
		.values({
			requestId: id,
			userId: user.id,
			body: text,
			isInternal,
		})
		.returning({
			id: comments.id,
			body: comments.body,
			createdAt: comments.createdAt,
			userId: comments.userId,
			isInternal: comments.isInternal,
		});

	await logActivity(id, user.id, isInternal ? "internal_comment_added" : "comment_added", {
		commentId: created.id,
		preview: text.slice(0, 100),
	});

	return {
		...created,
		authorName: (user as { name?: string }).name ?? "Unknown",
		authorImage: (user as { image?: string | null }).image ?? null,
	};
});
