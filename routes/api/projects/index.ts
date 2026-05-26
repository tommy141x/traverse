import { defineHandler } from "void";
import { db, asc, eq } from "void/db";
import { getUser } from "void/auth";
import { projects } from "@schema";

// Public project list — private projects hidden from unauthenticated users
export const GET = defineHandler(async (c) => {
	const user = getUser();
	const isAdmin = (user as { role?: string } | null)?.role === "admin";

	const rows = await db
		.select()
		.from(projects)
		.where(isAdmin ? undefined : eq(projects.isPrivate, false))
		.orderBy(asc(projects.name));

	return rows;
});
