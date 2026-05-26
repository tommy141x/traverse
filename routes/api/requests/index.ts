import { defineHandler } from "void";
import { db, and, eq, or, like, sql, desc, asc } from "void/db";
import { getUser, requireAuth } from "void/auth";
import { requests, votes, settings } from "@schema";
import { logActivity } from "@routes/activity";
import { sendDiscordWebhook, newRequestEmbed } from "@routes/discord";

export const GET = defineHandler(async (c) => {
	const user = getUser();
	const userId = user?.id ?? null;

	const type = c.req.query("type");
	const status = c.req.query("status");
	const product = c.req.query("product");
	const q = c.req.query("q");
	const sort = c.req.query("sort") ?? "latest";
	const excludeKanban = c.req.query("excludeKanban");

	const conditions = [];
	if (type && type !== "all") conditions.push(eq(requests.type, type as "feature" | "idea" | "bug"));
	if (status && status !== "all") conditions.push(eq(requests.status, status as "open" | "accepted" | "denied" | "already_exists"));
	if (product && product !== "all") conditions.push(eq(requests.product, product));
	if (q) conditions.push(or(like(requests.title, `%${q}%`), like(requests.description, `%${q}%`))!);
	if (excludeKanban) {
		const vals = excludeKanban.split(",").map(v => v.trim()).filter(v => /^[a-z0-9_]+$/.test(v));
		if (vals.length > 0) {
			let neExpr = sql`${requests.kanbanStatus} != ${vals[0]}`;
			for (let i = 1; i < vals.length; i++) {
				neExpr = sql`${neExpr} AND ${requests.kanbanStatus} != ${vals[i]}`;
			}
			conditions.push(sql`(${requests.kanbanStatus} IS NULL OR (${neExpr}))`);
		}
	}

	const rows = await db
		.select({
			id: requests.id,
			type: requests.type,
			status: requests.status,
			product: requests.product,
			title: requests.title,
			description: requests.description,
			userId: requests.userId,
			assigneeId: requests.assigneeId,
			submittedAt: requests.submittedAt,
			voteCount: sql<number>`coalesce(sum(${votes.value}), 0)`,
			commentCount: sql<number>`(select count(*) from comments c where c.request_id = ${requests.id} and c.is_internal = 0)`,
			userVote: userId
				? sql<number | null>`max(case when ${votes.userId} = ${userId} then ${votes.value} end)`
				: sql<null>`null`,
			authorName: sql<string>`coalesce((select name from "user" u where u.id = ${requests.userId}), 'Unknown')`,
			authorImage: sql<string | null>`(select image from "user" u where u.id = ${requests.userId})`,
		})
		.from(requests)
		.leftJoin(votes, eq(votes.requestId, requests.id))
		.where(conditions.length ? and(...conditions) : undefined)
		.groupBy(requests.id)
		.orderBy(
			sort === "top"
				? desc(sql`coalesce(sum(${votes.value}), 0)`)
				: sort === "oldest"
					? asc(requests.submittedAt)
					: desc(requests.submittedAt),
		)
		.limit(200);

	return rows;
});

export const POST = defineHandler(async (c) => {
	const user = requireAuth(c);
	const body = await c.req.json() as Record<string, unknown>;
	const { type, product, title, description } = body;

	if (typeof type !== "string" || typeof product !== "string" || typeof title !== "string" || typeof description !== "string")
		return c.json({ error: "Invalid request body" }, 400);
	if (!["feature", "idea", "bug"].includes(type))
		return c.json({ error: "Invalid type" }, 400);
	if (typeof product !== "string" || !product.trim() || product.trim().length > 50)
		return c.json({ error: "Invalid product" }, 400);
	if (title.trim().length < 3 || title.trim().length > 200)
		return c.json({ error: "Title must be 3–200 characters" }, 400);
	if (description.trim().length < 20 || description.trim().length > 5000)
		return c.json({ error: "Description must be 20–5000 characters" }, 400);

	const [created] = await db
		.insert(requests)
		.values({
			type: type as "feature" | "idea" | "bug",
			product: product.trim(),
			title: title.trim(),
			description: description.trim(),
			userId: user.id,
			status: "open",
		})
		.returning({ id: requests.id });

	await logActivity(created.id, user.id, "created");

	// Discord notification
	try {
		const [settingsRow] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
		if (settingsRow) {
			const appSettings = JSON.parse(settingsRow.value) as Record<string, unknown>;
			const discord = appSettings.discord as Record<string, unknown> | null;
			if (discord?.enabled && typeof discord.webhookUrl === "string") {
				const events = discord.events as Record<string, unknown> | null;
				if (events?.newRequest) {
					const baseUrl = new URL(c.req.url).origin;
					sendDiscordWebhook(discord.webhookUrl, [
						newRequestEmbed({
							id: created.id,
							type,
							product: product.trim(),
							title: title.trim(),
							description: description.trim(),
							authorName: (user as { name?: string }).name ?? "Unknown",
							baseUrl,
						}),
					]).catch(() => { /* non-blocking */ });
				}
			}
		}
	} catch { /* non-blocking */ }

	return { id: created.id };
});
