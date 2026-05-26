import { db } from "void/db";
import { activity } from "@schema";

export type ActivityType =
	| "created"
	| "status_change"
	| "kanban_change"
	| "priority_change"
	| "type_change"
	| "product_change"
	| "assigned"
	| "unassigned"
	| "label_added"
	| "label_removed"
	| "comment_added"
	| "internal_comment_added"
	| "gitea_issue_created"
	| "gitea_issue_updated"
	| "gitea_issue_closed"
	| "gitea_issue_reopened"
	| "gitea_labels_synced"
	| "gitea_webhook_received";

export async function logActivity(
	requestId: number,
	userId: string,
	type: ActivityType,
	metadata?: Record<string, unknown>,
): Promise<void> {
	await db.insert(activity).values({
		requestId,
		userId,
		type,
		metadata: metadata ? JSON.stringify(metadata) : null,
	});
}
