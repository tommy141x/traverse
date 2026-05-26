import { defineHandler } from "void";
import { db, and, eq, asc, sql } from "void/db";
import { getUser } from "void/auth";
import { requests, votes, comments, labels, requestLabels, activity } from "@schema";

export const GET = defineHandler(async (c) => {
	const user = getUser();
	const userId = user?.id ?? null;
	const isAdmin = (user as { role?: string } | null)?.role === "admin";
	const id = Number(c.req.param("id"));

	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const [request] = await db
		.select({
			id: requests.id,
			type: requests.type,
			status: requests.status,
			product: requests.product,
			title: requests.title,
			description: requests.description,
			userId: requests.userId,
			assigneeId: requests.assigneeId,
			projectId: requests.projectId,
			submittedAt: requests.submittedAt,
			updatedAt: requests.updatedAt,
			kanbanStatus: requests.kanbanStatus,
			priority: requests.priority,
			giteaIssueNumber: requests.giteaIssueNumber,
			giteaIssueUrl: requests.giteaIssueUrl,
			authorName: sql<string>`coalesce((select name from "user" u where u.id = ${requests.userId}), 'Unknown')`,
			authorImage: sql<string | null>`(select image from "user" u where u.id = ${requests.userId})`,
			assigneeName: sql<string | null>`(select name from "user" u where u.id = ${requests.assigneeId})`,
			assigneeImage: sql<string | null>`(select image from "user" u where u.id = ${requests.assigneeId})`,
		})
		.from(requests)
		.where(eq(requests.id, id))
		.limit(1);

	if (!request) return c.json({ error: "Not found" }, 404);

	// Filter internal comments for non-admins
	const commentConditions = [eq(comments.requestId, id)];
	if (!isAdmin) commentConditions.push(eq(comments.isInternal, false));

	const [[voteAgg], userVoteRows, commentRows, labelRows] = await Promise.all([
		db
			.select({ total: sql<number>`coalesce(sum(${votes.value}), 0)` })
			.from(votes)
			.where(eq(votes.requestId, id)),

		userId
			? db
				.select({ value: votes.value })
				.from(votes)
				.where(and(eq(votes.requestId, id), eq(votes.userId, userId)))
				.limit(1)
			: Promise.resolve([] as { value: number }[]),

		db
			.select({
				id: comments.id,
				body: comments.body,
				userId: comments.userId,
				isInternal: comments.isInternal,
				createdAt: comments.createdAt,
				authorName: sql<string>`coalesce((select name from "user" u where u.id = ${comments.userId}), 'Unknown')`,
				authorImage: sql<string | null>`(select image from "user" u where u.id = ${comments.userId})`,
			})
			.from(comments)
			.where(and(...commentConditions))
			.orderBy(asc(comments.createdAt)),

		db
			.select({
				id: labels.id,
				name: labels.name,
				color: labels.color,
			})
			.from(labels)
			.innerJoin(requestLabels, eq(requestLabels.labelId, labels.id))
			.where(eq(requestLabels.requestId, id)),
	]);

	return {
		request: {
			...request,
			giteaIssueNumber: isAdmin ? request.giteaIssueNumber : null,
			giteaIssueUrl: isAdmin ? request.giteaIssueUrl : null,
			voteCount: voteAgg?.total ?? 0,
			commentCount: commentRows.filter(c => !c.isInternal).length,
			userVote: userVoteRows[0]?.value ?? null,
			labels: labelRows,
		},
		comments: commentRows,
	};
});
