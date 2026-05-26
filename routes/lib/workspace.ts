import { db, eq, sql } from "void/db";
import { settings } from "@schema";

export async function getOrCreateWorkspaceOrg(): Promise<string> {
	const [row] = await db.select().from(settings).where(eq(settings.key, "workspace_org_id")).limit(1);
	if (row) return row.value;

	const id = crypto.randomUUID();
	const now = Date.now();

	await db.run(sql`
		INSERT INTO organization (id, name, slug, createdAt)
		VALUES (${id}, 'Workspace', 'traverse-workspace', ${now})
		ON CONFLICT(slug) DO NOTHING
	`);

	const [existing] = (await db.all(sql`SELECT id FROM organization WHERE slug = 'traverse-workspace'`)) as { id: string }[];
	const actualId = existing?.id ?? id;

	await db.insert(settings)
		.values({ key: "workspace_org_id", value: actualId })
		.onConflictDoUpdate({ target: settings.key, set: { value: actualId } });

	return actualId;
}

export async function getWorkspaceOrgId(): Promise<string | null> {
	const [row] = await db.select().from(settings).where(eq(settings.key, "workspace_org_id")).limit(1);
	return row?.value ?? null;
}
