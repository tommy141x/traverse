// Discord webhook utility

export interface DiscordField {
	name: string;
	value: string;
	inline?: boolean;
}

export interface DiscordEmbed {
	title?: string;
	description?: string;
	url?: string;
	color?: number;
	fields?: DiscordField[];
	footer?: { text: string };
	timestamp?: string;
}

export async function sendDiscordWebhook(webhookUrl: string, embeds: DiscordEmbed[]): Promise<void> {
	const res = await fetch(webhookUrl, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ embeds }),
	});
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(`Discord webhook ${res.status}: ${body}`);
	}
}

// Hex color constants for embeds
export const COLORS = {
	blue:   0x3b82f6,
	green:  0x22c55e,
	red:    0xef4444,
	amber:  0xf59e0b,
	violet: 0x8b5cf6,
	cyan:   0x06b6d4,
	gray:   0x71717a,
} as const;

// ── Embed builders ────────────────────────────────────────────────────────────

export function newRequestEmbed(opts: {
	id: number;
	type: string;
	product: string;
	title: string;
	description: string;
	authorName: string;
	baseUrl: string;
}): DiscordEmbed {
	const typeColor: Record<string, number> = {
		feature: COLORS.blue,
		bug: COLORS.red,
		idea: COLORS.amber,
	};

	return {
		title: opts.title,
		url: `${opts.baseUrl}/requests/${opts.id}`,
		description: opts.description.slice(0, 300) + (opts.description.length > 300 ? "…" : ""),
		color: typeColor[opts.type] ?? COLORS.gray,
		fields: [
			{ name: "Type", value: opts.type.toUpperCase(), inline: true },
			{ name: "Product", value: opts.product, inline: true },
			{ name: "Submitted by", value: opts.authorName, inline: true },
		],
		timestamp: new Date().toISOString(),
	};
}

export function statusChangeEmbed(opts: {
	id: number;
	title: string;
	oldStatus: string;
	newStatus: string;
	changedBy: string;
	baseUrl: string;
}): DiscordEmbed {
	return {
		title: `Status updated: ${opts.title}`,
		url: `${opts.baseUrl}/requests/${opts.id}`,
		color: COLORS.cyan,
		fields: [
			{ name: "From", value: opts.oldStatus, inline: true },
			{ name: "To", value: opts.newStatus, inline: true },
			{ name: "By", value: opts.changedBy, inline: true },
		],
		timestamp: new Date().toISOString(),
	};
}

export function newCommentEmbed(opts: {
	id: number;
	title: string;
	comment: string;
	authorName: string;
	baseUrl: string;
}): DiscordEmbed {
	return {
		title: `New comment on: ${opts.title}`,
		url: `${opts.baseUrl}/requests/${opts.id}`,
		description: opts.comment.slice(0, 300) + (opts.comment.length > 300 ? "…" : ""),
		color: COLORS.violet,
		fields: [
			{ name: "By", value: opts.authorName, inline: true },
		],
		timestamp: new Date().toISOString(),
	};
}
