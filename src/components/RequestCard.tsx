import { A } from "@solidjs/router";
import { Show, useContext } from "solid-js";
import type { RequestSummary } from "@/lib/api";
import { SettingsContext } from "@/lib/settings";
import { formatTimeAgo, makeReqId } from "@/lib/utils";
import IconChevronUp from "~icons/lucide/chevron-up";
import IconMessageSquare from "~icons/lucide/message-square";

export function TypeBadge(props: { type: string }) {
	const styles: Record<string, string> = {
		feature: "bg-blue-500/15 text-blue-400 border-blue-500/25",
		bug: "bg-red-500/15 text-red-400 border-red-500/25",
		idea: "bg-amber-500/15 text-amber-400 border-amber-500/25",
	};
	const labels: Record<string, string> = { feature: "FEATURE", bug: "BUG", idea: "IDEA" };
	return (
		<span class={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider border ${styles[props.type] ?? "bg-secondary text-muted-foreground border-border"}`}>
			{labels[props.type] ?? props.type.toUpperCase()}
		</span>
	);
}

export function StatusBadge(props: { status: string }) {
	const styles: Record<string, string> = {
		open: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
		accepted: "bg-green-500/15 text-green-400 border-green-500/25",
		denied: "bg-red-500/15 text-red-400 border-red-500/25",
		already_exists: "bg-orange-500/15 text-orange-400 border-orange-500/25",
	};
	const { settings } = useContext(SettingsContext);
	const label = () => settings().requestStatuses.find(s => s.value === props.status)?.label ?? props.status;
	return (
		<span class={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider border ${styles[props.status] ?? "bg-secondary text-muted-foreground border-border"}`}>
			{label().toUpperCase()}
		</span>
	);
}

export function ProductBadge(props: { product: string }) {
	const styles: Record<string, string> = {
		tRadio: "bg-sky-500/15 text-sky-400 border-sky-500/25",
		tCAD: "bg-violet-500/15 text-violet-400 border-violet-500/25",
	};
	const { settings } = useContext(SettingsContext);
	const label = () => settings().products.find(p => p.value === props.product)?.label ?? props.product;
	return (
		<span class={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider border uppercase ${styles[props.product] ?? "bg-secondary text-muted-foreground border-border"}`}>
			{label()}
		</span>
	);
}

export default function RequestCard(props: { request: RequestSummary }) {
	const req = () => props.request;
	const upvoted = () => req().userVote === 1;

	return (
		<A
			href={`/requests/${req().id}`}
			class="flex items-stretch gap-0 rounded-lg border border-border bg-card hover:border-border/60 hover:bg-card/80 transition-colors duration-150 no-underline group overflow-hidden"
		>
			{/* Vote column */}
			<div class={`flex flex-col items-center justify-start gap-0.5 w-12 flex-shrink-0 pt-4 px-2 border-r border-border ${upvoted() ? "bg-primary/5" : ""}`}>
				<IconChevronUp class={`h-4 w-4 transition-colors ${upvoted() ? "text-primary" : "text-muted-foreground/60 group-hover:text-muted-foreground"}`} />
				<span class={`text-[16px] font-bold tabular-nums leading-none ${upvoted() ? "text-primary" : "text-foreground"}`}>
					{req().voteCount}
				</span>
			</div>

			{/* Content */}
			<div class="flex-1 min-w-0 p-4">
				<div class="flex items-center gap-1.5 mb-2 flex-wrap">
					<TypeBadge type={req().type} />
					<StatusBadge status={req().status} />
					<ProductBadge product={req().product} />
					<span class="text-[10px] font-mono text-muted-foreground/60">{makeReqId(req().id)}</span>
				</div>

				<p class="text-[15px] font-semibold text-foreground leading-snug mb-1.5 group-hover:text-primary transition-colors">
					{req().title}
				</p>

				<p class="text-[13px] text-muted-foreground leading-relaxed line-clamp-2 mb-3">
					{req().description}
				</p>

				<div class="flex items-center justify-between">
					<div class="flex items-center gap-1.5">
						<Show when={req().authorImage}>
							<img src={req().authorImage!} alt="" class="w-5 h-5 rounded-full object-cover" />
						</Show>
						<span class="text-[12px] text-muted-foreground">{req().authorName}</span>
					</div>
					<div class="flex items-center gap-3 text-[12px] text-muted-foreground">
						<Show when={req().commentCount > 0}>
							<span class="flex items-center gap-1">
								<IconMessageSquare class="h-3 w-3" />
								{req().commentCount}
							</span>
						</Show>
						<span>{formatTimeAgo(req().submittedAt)}</span>
					</div>
				</div>
			</div>
		</A>
	);
}
