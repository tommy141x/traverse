import { sql } from "void/db";
import { index, integer, sqliteTable, text, unique } from "void/schema-d1";

export const requests = sqliteTable("requests", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	type: text("type", { enum: ["feature", "idea", "bug"] }).notNull(),
	status: text("status", { enum: ["open", "accepted", "denied", "already_exists"] })
		.notNull()
		.default("open"),
	product: text("product").notNull(),
	title: text("title").notNull(),
	description: text("description").notNull(),
	userId: text("user_id").notNull(),
	assigneeId: text("assignee_id"),
	projectId: integer("project_id"),
	submittedAt: text("submitted_at").notNull().default(sql`(datetime('now'))`),
	updatedAt: text("updated_at").notNull().default(sql`(datetime('now'))`),
	kanbanStatus: text("kanban_status"),
	priority: text("priority", { enum: ["low", "medium", "high"] }),
	giteaIssueId: integer("gitea_issue_id"),
	giteaIssueNumber: integer("gitea_issue_number"),
	giteaIssueUrl: text("gitea_issue_url"),
});

export const votes = sqliteTable(
	"votes",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		requestId: integer("request_id")
			.notNull()
			.references(() => requests.id, { onDelete: "cascade" }),
		userId: text("user_id").notNull(),
		value: integer("value").notNull(),
		createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
	},
	(t) => [unique().on(t.requestId, t.userId)],
);

export const comments = sqliteTable(
	"comments",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		requestId: integer("request_id")
			.notNull()
			.references(() => requests.id, { onDelete: "cascade" }),
		userId: text("user_id").notNull(),
		body: text("body").notNull(),
		isInternal: integer("is_internal", { mode: "boolean" }).notNull().default(false),
		createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
		updatedAt: text("updated_at").notNull().default(sql`(datetime('now'))`),
	},
	(t) => [index("comments_request_id_idx").on(t.requestId)],
);

export const userRoles = sqliteTable("user_roles", {
	userId: text("user_id").primaryKey(),
	role: text("role", { enum: ["admin", "user"] }).notNull().default("user"),
});

export const settings = sqliteTable("settings", {
	key: text("key").primaryKey(),
	value: text("value").notNull(),
});

// ── Projects ──────────────────────────────────────────────────────────────────

export const projects = sqliteTable("projects", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	description: text("description"),
	icon: text("icon").default("layers"),
	color: text("color").default("blue"),
	isPrivate: integer("is_private", { mode: "boolean" }).notNull().default(false),
	createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
	updatedAt: text("updated_at").notNull().default(sql`(datetime('now'))`),
});

export const projectKanbanColumns = sqliteTable(
	"project_kanban_columns",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
		value: text("value").notNull(),
		label: text("label").notNull(),
		color: text("color").notNull().default("default"),
		isDone: integer("is_done", { mode: "boolean" }).notNull().default(false),
		position: integer("position").notNull().default(0),
	},
	(t) => [index("project_kanban_columns_project_id_idx").on(t.projectId)],
);

// ── Labels ────────────────────────────────────────────────────────────────────

export const labels = sqliteTable("labels", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	name: text("name").notNull(),
	color: text("color").notNull().default("#6366f1"),
	projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
});

export const requestLabels = sqliteTable(
	"request_labels",
	{
		requestId: integer("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
		labelId: integer("label_id").notNull().references(() => labels.id, { onDelete: "cascade" }),
	},
	(t) => [unique().on(t.requestId, t.labelId)],
);

// ── Activity log ──────────────────────────────────────────────────────────────

export const activity = sqliteTable(
	"activity",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		requestId: integer("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
		userId: text("user_id").notNull(),
		type: text("type").notNull(),
		metadata: text("metadata"),
		createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
	},
	(t) => [index("activity_request_id_idx").on(t.requestId)],
);
