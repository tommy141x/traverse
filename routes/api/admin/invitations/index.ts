import { defineHandler } from "void";
import { db, eq, sql } from "void/db";
import { settings } from "@schema";
import { sendSmtpEmail, invitationEmailHtml } from "@routes/email";
import { requireAdmin } from "@routes/auth";
import { getOrCreateWorkspaceOrg, getWorkspaceOrgId } from "@routes/workspace";
import { getSmtpConfig } from "../settings";

// GET — list pending invitations
export const GET = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const orgId = await getWorkspaceOrgId();
	if (!orgId) return [];

	const invitations = await db.all(sql`
		SELECT
			i.id,
			i.email,
			i.role,
			i.status,
			i.expiresAt,
			i.createdAt,
			u.name AS inviterName
		FROM invitation i
		LEFT JOIN "user" u ON u.id = i.inviterId
		WHERE i.organizationId = ${orgId}
		ORDER BY i.createdAt DESC
		LIMIT 100
	`) as Array<{
		id: string;
		email: string;
		role: string;
		status: string;
		expiresAt: number;
		createdAt: number;
		inviterName: string;
	}>;

	return invitations;
});

// POST — send an invitation
export const POST = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const body = await c.req.json() as Record<string, unknown>;
	const email = body.email;
	const role = body.role ?? "member";

	if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
		return c.json({ error: "Valid email is required" }, 400);
	}
	if (typeof role !== "string" || !["owner", "admin", "member"].includes(role)) {
		return c.json({ error: "Invalid role" }, 400);
	}

	// Ensure workspace org exists
	const orgId = await getOrCreateWorkspaceOrg();

	// Check if already a member
	const [existingMember] = (await db.all(sql`
		SELECT m.id FROM member m
		JOIN "user" u ON u.id = m.userId
		WHERE m.organizationId = ${orgId} AND u.email = ${email}
	`)) as { id: string }[];
	if (existingMember) {
		return c.json({ error: "User is already a member of this workspace" }, 409);
	}

	// Cancel any existing pending invitations for this email
	await db.run(sql`
		UPDATE invitation SET status = 'cancelled'
		WHERE organizationId = ${orgId} AND email = ${email} AND status = 'pending'
	`);

	// Create the invitation
	const invId = crypto.randomUUID();
	const now = Date.now();
	const expiresAt = now + 48 * 60 * 60 * 1000; // 48 hours

	await db.run(sql`
		INSERT INTO invitation (id, organizationId, email, role, status, expiresAt, inviterId, createdAt)
		VALUES (${invId}, ${orgId}, ${email}, ${role}, 'pending', ${expiresAt}, ${(admin as { id: string }).id}, ${now})
	`);

	// Get app settings for email + org name
	const [settingsRow] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	let appSettings: Record<string, unknown> = {};
	try { if (settingsRow) appSettings = JSON.parse(settingsRow.value); } catch { /* empty */ }

	const orgName = String(appSettings.orgName ?? "Traverse");
	const baseUrl = new URL(c.req.url).origin;
	const inviteUrl = `${baseUrl}/invite/${invId}`;

	// Send email if SMTP configured
	const smtpConfig = getSmtpConfig(appSettings);
	let emailSent = false;
	if (smtpConfig) {
		try {
			const { html, text } = invitationEmailHtml({
				orgName,
				inviterName: (admin as { name?: string }).name ?? "An admin",
				inviteUrl,
			});
			await sendSmtpEmail(smtpConfig, email, `You've been invited to ${orgName}`, html, text);
			emailSent = true;
		} catch (err) {
			console.error("Failed to send invitation email:", err);
		}
	}

	return { ok: true, invitationId: invId, inviteUrl, emailSent };
});
