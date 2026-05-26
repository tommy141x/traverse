import { defineHandler } from "void";
import { db, eq } from "void/db";
import { settings } from "@schema";
import { requireAdmin } from "@routes/auth";
import { DEFAULT_ORG_NAME, DEFAULT_PRODUCTS, DEFAULT_REQUEST_STATUSES, DEFAULT_KANBAN_COLUMNS } from "@routes/defaults";

export interface GiteaSettings {
	enabled: boolean;
	baseUrl: string;
	token: string;
	owner: string;
	repo: string;
	autoCreate: boolean;
	syncLabels: boolean;
	closeOnDenied: boolean;
	reopenOnReopen: boolean;
	webhookSecret: string;
	webhookId: number | null;
}

const DEFAULT = {
	orgName: DEFAULT_ORG_NAME,
	orgLogo: null as string | null,
	accentColor: null as string | null,
	products: DEFAULT_PRODUCTS,
	requestStatuses: DEFAULT_REQUEST_STATUSES,
	kanbanColumns: DEFAULT_KANBAN_COLUMNS,
	email: null as {
		enabled: boolean;
		host: string;
		port: number;
		secure: boolean;
		user: string;
		pass: string;
		fromEmail: string;
		fromName: string;
	} | null,
	discord: null as {
		enabled: boolean;
		webhookUrl: string;
		events: {
			newRequest: boolean;
			statusChange: boolean;
			newComment: boolean;
		};
	} | null,
	gitea: null as GiteaSettings | null,
};

export function getSmtpConfig(appSettings: Record<string, unknown>) {
	const email = appSettings.email as Record<string, unknown> | null;
	if (!email?.enabled) return null;
	if (!email.host || !email.user || !email.pass || !email.fromEmail) return null;
	return {
		host: String(email.host),
		port: Number(email.port ?? 587),
		secure: Boolean(email.secure),
		user: String(email.user),
		pass: String(email.pass),
		fromEmail: String(email.fromEmail),
		fromName: String(email.fromName ?? ""),
	};
}

export function getGiteaConfig(appSettings: Record<string, unknown>): (GiteaSettings & { baseUrl: string; token: string; owner: string; repo: string }) | null {
	const g = appSettings.gitea as GiteaSettings | null;
	if (!g?.enabled || !g.baseUrl || !g.token || !g.owner || !g.repo) return null;
	return g;
}

export const GET = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const [row] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
	const base = row ? (() => { try { return { ...DEFAULT, ...JSON.parse(row.value) }; } catch { return DEFAULT; } })() : DEFAULT;

	// Strip SMTP password — write-only credential, never returned
	if (base.email) {
		base.email = { ...base.email, pass: "" };
	}
	// Strip Gitea secrets — write-only credentials, never returned
	if (base.gitea) {
		base.gitea = { ...base.gitea, token: "", webhookSecret: "" };
	}
	return base;
});

export const PUT = defineHandler(async (c) => {
	const admin = requireAdmin(c);
	if (!admin) return c.json({ error: "Forbidden" }, 403);

	const body = await c.req.json() as Record<string, unknown>;

	if (typeof body.orgName !== "string" || !body.orgName.trim())
		return c.json({ error: "orgName is required" }, 400);

	// Validate products
	const SLUG_RE = /^[a-z0-9_]+$/;
	const rawProducts = Array.isArray(body.products) ? body.products : DEFAULT.products;
	const products = (rawProducts as unknown[])
		.filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null)
		.filter(p => typeof p.value === "string" && SLUG_RE.test(p.value) && typeof p.label === "string" && p.label.trim())
		.map(p => ({ value: String(p.value), label: String(p.label).trim().slice(0, 100) }));

	// Validate requestStatuses
	const rawStatuses = Array.isArray(body.requestStatuses) ? body.requestStatuses : DEFAULT.requestStatuses;
	const requestStatuses = (rawStatuses as unknown[])
		.filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
		.filter(s => typeof s.value === "string" && SLUG_RE.test(s.value) && typeof s.label === "string" && s.label.trim())
		.map(s => ({ value: String(s.value), label: String(s.label).trim().slice(0, 100), isResolved: Boolean(s.isResolved) }));

	// Validate kanbanColumns
	const KANBAN_COLORS_VALID = ["default", "blue", "amber", "violet", "green", "red", "pink", "orange", "primary"];
	const rawColumns = Array.isArray(body.kanbanColumns) ? body.kanbanColumns : DEFAULT.kanbanColumns;
	const kanbanColumns = (rawColumns as unknown[])
		.filter((col): col is Record<string, unknown> => typeof col === "object" && col !== null)
		.filter(col => typeof col.value === "string" && SLUG_RE.test(col.value) && typeof col.label === "string" && col.label.trim())
		.map(col => ({
			value: String(col.value),
			label: String(col.label).trim().slice(0, 100),
			isDone: Boolean(col.isDone),
			color: KANBAN_COLORS_VALID.includes(String(col.color)) ? String(col.color) : "default",
		}));

	// Validate accentColor format (HSL channels: "H S% L%")
	const HSL_CHANNELS_RE = /^\d{1,3}\s+\d{1,3}%\s+\d{1,3}%$/;
	const accentColor = typeof body.accentColor === "string" && HSL_CHANNELS_RE.test(body.accentColor.trim())
		? body.accentColor.trim()
		: null;

	// Validate orgLogo URL (block javascript: protocol)
	const rawLogo = typeof body.orgLogo === "string" && body.orgLogo.trim() ? body.orgLogo.trim() : null;
	const orgLogo = rawLogo && !rawLogo.toLowerCase().startsWith("javascript:") ? rawLogo : null;

	// Validate email config if provided
	let emailConfig = null;
	if (body.email && typeof body.email === "object") {
		const e = body.email as Record<string, unknown>;
		if (e.enabled) {
			if (!e.host || !e.user || !e.fromEmail)
				return c.json({ error: "Email config requires host, user, and fromEmail" }, 400);

			// Read the existing stored password if the client sent an empty string (stripped on GET)
			let pass = typeof e.pass === "string" ? e.pass : "";
			if (!pass) {
				const [existingRow] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
				if (existingRow) {
					try {
						const stored = JSON.parse(existingRow.value) as Record<string, unknown>;
						const storedEmail = stored.email as Record<string, unknown> | null;
						if (storedEmail?.pass) pass = String(storedEmail.pass);
					} catch { /* ignore */ }
				}
			}

			if (!pass)
				return c.json({ error: "Email config requires pass" }, 400);

			emailConfig = {
				enabled: Boolean(e.enabled),
				host: String(e.host).trim(),
				port: Number(e.port ?? 587),
				secure: Boolean(e.secure),
				user: String(e.user).trim(),
				pass,
				fromEmail: String(e.fromEmail).trim(),
				fromName: String(e.fromName ?? "").trim(),
			};
		} else {
			emailConfig = { ...(DEFAULT.email ?? {}), ...e, enabled: false };
		}
	}

	// Validate discord config if provided
	let discordConfig = null;
	if (body.discord && typeof body.discord === "object") {
		const d = body.discord as Record<string, unknown>;
		discordConfig = {
			enabled: Boolean(d.enabled),
			webhookUrl: typeof d.webhookUrl === "string" ? d.webhookUrl.trim() : "",
			events: {
				newRequest: Boolean((d.events as Record<string, unknown>)?.newRequest ?? true),
				statusChange: Boolean((d.events as Record<string, unknown>)?.statusChange ?? true),
				newComment: Boolean((d.events as Record<string, unknown>)?.newComment ?? false),
			},
		};
	}

	// Validate gitea config if provided
	let giteaConfig: GiteaSettings | null = null;
	if (body.gitea && typeof body.gitea === "object") {
		const g = body.gitea as Record<string, unknown>;

		// Preserve token and webhookSecret if empty (write-only)
		let token = typeof g.token === "string" ? g.token.trim() : "";
		let webhookSecret = typeof g.webhookSecret === "string" ? g.webhookSecret.trim() : "";

		if (!token || !webhookSecret) {
			const [existingRow] = await db.select().from(settings).where(eq(settings.key, "app")).limit(1);
			if (existingRow) {
				try {
					const stored = JSON.parse(existingRow.value) as Record<string, unknown>;
					const storedGitea = stored.gitea as Record<string, unknown> | null;
					if (storedGitea) {
						if (!token && storedGitea.token) token = String(storedGitea.token);
						if (!webhookSecret && storedGitea.webhookSecret) webhookSecret = String(storedGitea.webhookSecret);
					}
				} catch { /* ignore */ }
			}
		}

		const webhookId = typeof g.webhookId === "number" ? g.webhookId : null;

		giteaConfig = {
			enabled: Boolean(g.enabled),
			baseUrl: typeof g.baseUrl === "string" ? g.baseUrl.trim().replace(/\/$/, "") : "",
			token,
			owner: typeof g.owner === "string" ? g.owner.trim() : "",
			repo: typeof g.repo === "string" ? g.repo.trim() : "",
			autoCreate: Boolean(g.autoCreate ?? true),
			syncLabels: Boolean(g.syncLabels ?? true),
			closeOnDenied: Boolean(g.closeOnDenied ?? true),
			reopenOnReopen: Boolean(g.reopenOnReopen ?? true),
			webhookSecret,
			webhookId,
		};
	}

	const toSave = {
		orgName: String(body.orgName).trim().slice(0, 100),
		orgLogo,
		accentColor,
		products,
		requestStatuses,
		kanbanColumns,
		email: emailConfig,
		discord: discordConfig,
		gitea: giteaConfig,
	};

	await db.insert(settings)
		.values({ key: "app", value: JSON.stringify(toSave) })
		.onConflictDoUpdate({ target: settings.key, set: { value: JSON.stringify(toSave) } });

	return { ok: true };
});
