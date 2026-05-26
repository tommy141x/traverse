import { defineHandler } from "void";
import { db, eq, asc, and } from "void/db";
import { projects, projectKanbanColumns, requests } from "@schema";
import { requireAdmin } from "@routes/auth";

const SLUG_RE = /^[a-z0-9_]+$/;
const KANBAN_COLORS_VALID = ["default", "blue", "amber", "violet", "green", "red", "pink", "orange", "primary"];

// PATCH — update project metadata
export const PATCH = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const update: Partial<{
		name: string;
		description: string | null;
		icon: string;
		color: string;
		isPrivate: boolean;
	}> = {};

	if (typeof body.name === "string" && body.name.trim()) update.name = body.name.trim().slice(0, 100);
	if ("description" in body) update.description = typeof body.description === "string" ? body.description.trim() || null : null;
	if (typeof body.icon === "string") update.icon = body.icon;
	if (typeof body.color === "string") update.color = body.color;
	if (typeof body.isPrivate === "boolean") update.isPrivate = body.isPrivate;

	if (!Object.keys(update).length) return c.json({ error: "Nothing to update" }, 400);

	await db.update(projects).set(update).where(eq(projects.id, id));
	return { ok: true };
});

// DELETE — remove project
export const DELETE = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	await db.delete(projects).where(eq(projects.id, id));
	return { ok: true };
});

// PUT /api/admin/projects/:id/kanban — replace all kanban columns for a project
export const PUT = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id) || id < 1) return c.json({ error: "Not found" }, 404);

	const body = await c.req.json() as Record<string, unknown>;
	const columns = body.columns;

	if (!Array.isArray(columns)) return c.json({ error: "columns array required" }, 400);

	// Validate and sanitize incoming columns
	const validatedColumns = (columns as Record<string, unknown>[])
		.filter(col =>
			typeof col.value === "string" && SLUG_RE.test(col.value) &&
			typeof col.label === "string" && col.label.trim().length > 0
		)
		.map((col, i) => ({
			projectId: id,
			value: String(col.value),
			label: String(col.label).trim().slice(0, 100),
			color: KANBAN_COLORS_VALID.includes(String(col.color)) ? String(col.color) : "default",
			isDone: Boolean(col.isDone),
			position: i,
		}));

	// Before deleting columns, find values being removed and null-out affected requests
	const newValues = new Set(validatedColumns.map(col => col.value));
	const existingCols = await db.select({ value: projectKanbanColumns.value })
		.from(projectKanbanColumns)
		.where(eq(projectKanbanColumns.projectId, id));
	const removedValues = existingCols.map(c => c.value).filter(v => !newValues.has(v));

	if (removedValues.length > 0) {
		for (const val of removedValues) {
			await db.update(requests).set({ kanbanStatus: null }).where(
				and(eq(requests.projectId, id), eq(requests.kanbanStatus, val))
			);
		}
	}

	await db.delete(projectKanbanColumns).where(eq(projectKanbanColumns.projectId, id));

	if (validatedColumns.length > 0) {
		await db.insert(projectKanbanColumns).values(validatedColumns);
	}

	return { ok: true };
});
