import { defineHandler } from "void";
import { db, eq } from "void/db";
import { settings } from "@schema";
import { DEFAULT_ORG_NAME, DEFAULT_PRODUCTS, DEFAULT_REQUEST_STATUSES, DEFAULT_KANBAN_COLUMNS } from "@routes/defaults";

const DEFAULT = {
	orgName: DEFAULT_ORG_NAME,
	orgLogo: null as string | null,
	accentColor: null as string | null,
	products: DEFAULT_PRODUCTS,
	requestStatuses: DEFAULT_REQUEST_STATUSES,
	kanbanColumns: DEFAULT_KANBAN_COLUMNS,
};

export const GET = defineHandler(async () => {
	const [row] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	if (!row) return DEFAULT;

	let parsed: Record<string, unknown>;
	try { parsed = JSON.parse(row.value); }
	catch { return DEFAULT; }

	// Explicit allowlist — never expose email, discord, or any future admin-only keys
	return {
		orgName: typeof parsed.orgName === "string" ? parsed.orgName : DEFAULT.orgName,
		orgLogo: typeof parsed.orgLogo === "string" ? parsed.orgLogo : DEFAULT.orgLogo,
		accentColor: typeof parsed.accentColor === "string" ? parsed.accentColor : DEFAULT.accentColor,
		products: Array.isArray(parsed.products) ? parsed.products : DEFAULT.products,
		requestStatuses: Array.isArray(parsed.requestStatuses) ? parsed.requestStatuses : DEFAULT.requestStatuses,
		kanbanColumns: Array.isArray(parsed.kanbanColumns) ? parsed.kanbanColumns : DEFAULT.kanbanColumns,
	};
});
