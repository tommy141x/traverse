import { defineHandler } from "void";
import { db, asc, eq } from "void/db";
import { projects, projectKanbanColumns } from "@schema";
import { requireAdmin } from "@routes/auth";

const SLUG_RE = /^[a-z0-9_]+$/;

function toSlug(label: string): string {
	return label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || `project_${Date.now()}`;
}

// GET — list all projects with their kanban columns
export const GET = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const projectRows = await db.select().from(projects).orderBy(asc(projects.name));
	const columnRows = await db.select().from(projectKanbanColumns).orderBy(asc(projectKanbanColumns.position));

	return projectRows.map(p => ({
		...p,
		kanbanColumns: columnRows.filter(col => col.projectId === p.id),
	}));
});

// POST — create a project
export const POST = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const body = await c.req.json() as Record<string, unknown>;
	const name = typeof body.name === "string" ? body.name.trim() : "";
	if (!name || name.length > 100) return c.json({ error: "Name is required (max 100 chars)" }, 400);

	const providedSlug = typeof body.slug === "string" ? body.slug.trim() : "";
	const slug = providedSlug && SLUG_RE.test(providedSlug) ? providedSlug : toSlug(name);

	// Check slug uniqueness
	const [existing] = await db.select({ id: projects.id }).from(projects).where(eq(projects.slug, slug)).limit(1);
	if (existing) return c.json({ error: "A project with that slug already exists" }, 409);

	const [created] = await db.insert(projects).values({
		slug,
		name,
		description: typeof body.description === "string" ? body.description.trim() : null,
		icon: typeof body.icon === "string" ? body.icon : "layers",
		color: typeof body.color === "string" ? body.color : "blue",
		isPrivate: body.isPrivate === true,
	}).returning();

	// Create default kanban columns
	const defaultColumns = [
		{ value: "backlog",        label: "Backlog",             color: "default", isDone: false, position: 0 },
		{ value: "in_development", label: "In Development",      color: "blue",    isDone: false, position: 1 },
		{ value: "in_qa",          label: "In QA",               color: "amber",   isDone: false, position: 2 },
		{ value: "done",           label: "Ready for Release",   color: "violet",  isDone: false, position: 3 },
		{ value: "released",       label: "Released",            color: "primary", isDone: true,  position: 4 },
	];

	await db.insert(projectKanbanColumns).values(
		defaultColumns.map(col => ({ ...col, projectId: created.id })),
	);

	return created;
});
