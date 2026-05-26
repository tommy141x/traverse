import { defineHandler } from "void";
import { db, eq, sql } from "void/db";
import { requests, votes } from "@schema";

export const GET = defineHandler(async () => {
	const rows = await db
		.select({
			id: requests.id,
			type: requests.type,
			product: requests.product,
			title: requests.title,
			priority: requests.priority,
			kanbanStatus: requests.kanbanStatus,
			submittedAt: requests.submittedAt,
			voteCount: sql<number>`coalesce(sum(${votes.value}), 0)`,
			authorName: sql<string>`coalesce((select name from "user" u where u.id = ${requests.userId}), 'Unknown')`,
			authorImage: sql<string | null>`(select image from "user" u where u.id = ${requests.userId})`,
		})
		.from(requests)
		.leftJoin(votes, eq(votes.requestId, requests.id))
		.where(eq(requests.status, "accepted"))
		.groupBy(requests.id);

	const columns: Record<string, typeof rows> = {};
	for (const row of rows) {
		const key = row.kanbanStatus ?? "backlog";
		if (!columns[key]) columns[key] = [];
		columns[key].push(row);
	}

	return { columns };
});
