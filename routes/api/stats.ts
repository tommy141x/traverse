import { defineHandler } from "void";
import { db, and, eq, count } from "void/db";
import { requests } from "@schema";

export const GET = defineHandler(async () => {
	const [[open], [bugs], [ideas], [progress]] = await Promise.all([
		db.select({ n: count() }).from(requests).where(eq(requests.status, "open")),
		db.select({ n: count() }).from(requests).where(and(eq(requests.status, "open"), eq(requests.type, "bug"))),
		db.select({ n: count() }).from(requests).where(and(eq(requests.status, "open"), eq(requests.type, "idea"))),
		db.select({ n: count() }).from(requests).where(eq(requests.status, "accepted")),
	]);
	return {
		openRequests: open.n,
		openBugs: bugs.n,
		openIdeas: ideas.n,
		inProgress: progress.n,
	};
});
