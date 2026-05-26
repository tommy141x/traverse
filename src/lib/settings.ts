import { createContext, useContext, type Accessor } from "solid-js";

export interface ProductConfig {
	value: string;
	label: string;
}

export interface StatusConfig {
	value: string;
	label: string;
	isResolved: boolean;
}

export interface KanbanColumnConfig {
	value: string;
	label: string;
	isDone: boolean;
	color: string;
}

export interface EmailConfig {
	enabled: boolean;
	host: string;
	port: number;
	secure: boolean; // true = SMTPS 465, false = STARTTLS 587
	user: string;
	pass: string;
	fromEmail: string;
	fromName: string;
}

export interface DiscordConfig {
	enabled: boolean;
	webhookUrl: string;
	events: {
		newRequest: boolean;
		statusChange: boolean;
		newComment: boolean;
	};
}

export interface GiteaConfig {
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

export interface AppSettings {
	orgName: string;
	orgLogo: string | null;
	accentColor: string | null;
	products: ProductConfig[];
	requestStatuses: StatusConfig[];
	kanbanColumns: KanbanColumnConfig[];
	email: EmailConfig | null;
	discord: DiscordConfig | null;
	gitea: GiteaConfig | null;
}

export const DEFAULT_EMAIL: EmailConfig = {
	enabled: false,
	host: "",
	port: 587,
	secure: false,
	user: "",
	pass: "",
	fromEmail: "",
	fromName: "",
};

export const DEFAULT_DISCORD: DiscordConfig = {
	enabled: false,
	webhookUrl: "",
	events: { newRequest: true, statusChange: true, newComment: false },
};

export const DEFAULT_SETTINGS: AppSettings = {
	orgName: "TIMMYG Studios",
	orgLogo: null,
	accentColor: null,
	products: [
		{ value: "tRadio", label: "tRadio" },
		{ value: "tCAD", label: "tCAD" },
	],
	requestStatuses: [
		{ value: "open", label: "Open", isResolved: false },
		{ value: "accepted", label: "Accepted", isResolved: false },
		{ value: "denied", label: "Denied", isResolved: true },
		{ value: "already_exists", label: "Already Exists", isResolved: true },
	],
	kanbanColumns: [
		{ value: "backlog", label: "Backlog", isDone: false, color: "default" },
		{ value: "in_development", label: "In Development", isDone: false, color: "blue" },
		{ value: "in_qa", label: "In QA", isDone: false, color: "amber" },
		{ value: "done", label: "Ready for Release", isDone: false, color: "violet" },
		{ value: "released", label: "Released", isDone: true, color: "primary" },
	],
	email: null,
	discord: null,
	gitea: null,
};

// Tailwind class pairs for each named color — listed literally so UnoCSS includes them
export const KANBAN_COLORS: Record<string, { text: string; dot: string }> = {
	default: { text: "text-muted-foreground", dot: "bg-muted-foreground" },
	blue:    { text: "text-blue-400",         dot: "bg-blue-400" },
	amber:   { text: "text-amber-400",        dot: "bg-amber-400" },
	violet:  { text: "text-violet-400",       dot: "bg-violet-400" },
	green:   { text: "text-green-400",        dot: "bg-green-400" },
	red:     { text: "text-red-400",          dot: "bg-red-400" },
	pink:    { text: "text-pink-400",         dot: "bg-pink-400" },
	orange:  { text: "text-orange-400",       dot: "bg-orange-400" },
	primary: { text: "text-primary",          dot: "bg-primary" },
};

export const COLOR_OPTIONS = Object.entries(KANBAN_COLORS).map(([value]) => ({
	value,
	label: value.charAt(0).toUpperCase() + value.slice(1),
}));

// ── SolidJS context ──────────────────────────────────────────────────────────

export interface SettingsContextValue {
	settings: Accessor<AppSettings>;
	refetch: () => void;
}

export const SettingsContext = createContext<SettingsContextValue>({
	settings: () => DEFAULT_SETTINGS,
	refetch: () => {},
});

export function useSettings(): AppSettings {
	return useContext(SettingsContext).settings();
}

export function useSettingsContext(): SettingsContextValue {
	return useContext(SettingsContext);
}

// ── API helpers ──────────────────────────────────────────────────────────────

export function fetchSettings(): Promise<AppSettings> {
	return fetch("/api/settings")
		.then(r => (r.ok ? r.json() : DEFAULT_SETTINGS))
		.catch(() => DEFAULT_SETTINGS) as Promise<AppSettings>;
}

export async function adminSaveSettings(data: AppSettings): Promise<{ ok: boolean }> {
	const res = await fetch("/api/admin/settings", {
		method: "PUT",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
	if (!res.ok) {
		const err = await res.json().catch(() => ({ error: "Request failed" }));
		throw new Error((err as { error: string }).error ?? "Request failed");
	}
	return res.json() as Promise<{ ok: boolean }>;
}

// ── Color utilities ──────────────────────────────────────────────────────────

export function applyAccentColor(hslChannels: string | null) {
	if (typeof document === "undefined") return;
	if (hslChannels) {
		document.documentElement.style.setProperty("--primary", hslChannels);
	} else {
		document.documentElement.style.removeProperty("--primary");
	}
}

export function hexToHslChannels(hex: string): string {
	const r = parseInt(hex.slice(1, 3), 16) / 255;
	const g = parseInt(hex.slice(3, 5), 16) / 255;
	const b = parseInt(hex.slice(5, 7), 16) / 255;
	const max = Math.max(r, g, b), min = Math.min(r, g, b);
	const l = (max + min) / 2;
	let h = 0, s = 0;
	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		switch (max) {
			case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
			case g: h = ((b - r) / d + 2) / 6; break;
			case b: h = ((r - g) / d + 4) / 6; break;
		}
	}
	return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function hslChannelsToHex(channels: string): string {
	const m = channels.match(/^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
	if (!m) return "#000000";
	const h = parseFloat(m[1]) / 360;
	const s = parseFloat(m[2]) / 100;
	const l = parseFloat(m[3]) / 100;
	let r: number, g: number, b: number;
	if (s === 0) {
		r = g = b = l;
	} else {
		const hue2rgb = (p: number, q: number, t: number) => {
			if (t < 0) t += 1;
			if (t > 1) t -= 1;
			if (t < 1 / 6) return p + (q - p) * 6 * t;
			if (t < 1 / 2) return q;
			if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
			return p;
		};
		const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
		const p = 2 * l - q;
		r = hue2rgb(p, q, h + 1 / 3);
		g = hue2rgb(p, q, h);
		b = hue2rgb(p, q, h - 1 / 3);
	}
	const toHex = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function toSlug(label: string): string {
	return label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || `item_${Date.now()}`;
}
