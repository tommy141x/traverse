import { defineHandler } from "void";
import { db, eq, asc, sql } from "void/db";
import { getUser } from "void/auth";
import { activity, requests } from "@schema";

export const GET = defineHandler(async (c) => {
	const user = getUser();
	const isAdmin = (user as { role?: string } | null)?.role === "admin";
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const [exists] = await db
		.select({ id: requests.id })
		.from(requests)
		.where(eq(requests.id, id))
		.limit(1);
	if (!exists) return c.json({ error: "Not found" }, 404);

	const rows = await db
		.select({
			id: activity.id,
			type: activity.type,
			metadata: activity.metadata,
			createdAt: activity.createdAt,
			userId: activity.userId,
			authorName: sql<string>`coalesce((select name from "user" u where u.id = ${activity.userId}), 'Unknown')`,
			authorImage: sql<string | null>`(select image from "user" u where u.id = ${activity.userId})`,
		})
		.from(activity)
		.where(eq(activity.requestId, id))
		.orderBy(asc(activity.createdAt));

	const filtered = isAdmin ? rows : rows.filter(r => r.type !== "internal_comment_added");

	return filtered.map(r => ({
		...r,
		metadata: r.metadata ? JSON.parse(r.metadata) : null,
	}));
});
