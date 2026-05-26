import { createMemo, createResource, For, Show } from "solid-js";
import { A } from "@solidjs/router";
import { fetchRoadmap, type Priority, type RoadmapItem } from "@/lib/api";
import { TypeBadge, ProductBadge } from "@/components/RequestCard";
import { useSettingsContext, KANBAN_COLORS } from "@/lib/settings";
import { makeReqId } from "@/lib/utils";
import IconChevronUp from "~icons/lucide/chevron-up";

const PRIORITY_STYLES: Record<Priority, string> = {
	low:    "bg-secondary text-muted-foreground border-border",
	medium: "bg-amber-500/15 text-amber-400 border-amber-500/25",
	high:   "bg-red-500/15 text-red-400 border-red-500/25",
};

function PriorityBadge(props: { priority: Priority | null }) {
	return (
		<Show when={props.priority}>
			{(p) => (
				<span class={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider border uppercase ${PRIORITY_STYLES[p()]}`}>
					{p()}
				</span>
			)}
		</Show>
	);
}

function KanbanCard(props: { item: RoadmapItem }) {
	const item = () => props.item;
	return (
		<A
			href={`/requests/${item().id}`}
			class="block rounded-lg border border-border bg-card p-3 hover:border-primary/30 hover:bg-card/70 transition-colors duration-150 no-underline group"
		>
			<div class="flex items-start justify-between gap-2 mb-2">
				<div class="flex items-center gap-1 flex-wrap">
					<TypeBadge type={item().type} />
					<ProductBadge product={item().product} />
					<PriorityBadge priority={item().priority} />
				</div>
				<div class="flex items-center gap-0.5 text-[12px] font-bold text-muted-foreground flex-shrink-0 tabular-nums">
					<IconChevronUp class="h-3 w-3" />
					{item().voteCount}
				</div>
			</div>

			<p class="text-[13px] font-semibold text-foreground leading-snug mb-2.5 line-clamp-2 group-hover:text-primary transition-colors">
				{item().title}
			</p>

			<div class="flex items-center justify-between text-[11px] text-muted-foreground">
				<div class="flex items-center gap-1.5">
					<Show when={item().authorImage}>
						<img src={item().authorImage!} alt="" class="w-4 h-4 rounded-full object-cover" />
					</Show>
					<span>{item().authorName}</span>
				</div>
				<span class="font-mono opacity-60">{makeReqId(item().id)}</span>
			</div>
		</A>
	);
}

function ColumnSkeleton() {
	return (
		<div class="flex flex-col gap-2 p-3">
			<For each={[80, 60, 100, 70]}>
				{(h) => (
					<div class="rounded-lg border border-border bg-card p-3 animate-pulse">
						<div class="flex gap-1 mb-2">
							<div class="h-4 w-14 rounded bg-secondary" />
							<div class="h-4 w-10 rounded bg-secondary" />
						</div>
						<div class="h-3.5 rounded bg-secondary mb-1.5" style={`width: ${h}%`} />
						<div class="h-3 w-1/2 rounded bg-secondary" />
					</div>
				)}
			</For>
		</div>
	);
}

export default function Roadmap() {
	const [data] = createResource(fetchRoadmap);
	const { settings } = useSettingsContext();

	const columns = createMemo(() =>
		settings().kanbanColumns.map(col => {
			const colorInfo = KANBAN_COLORS[col.color] ?? KANBAN_COLORS.default;
			return { ...col, ...colorInfo, items: data()?.columns[col.value] ?? [] };
		})
	);

	const planned = () => columns().filter(c => !c.isDone).reduce((n, c) => n + c.items.length, 0);
	const shipped = () => columns().filter(c => c.isDone).reduce((n, c) => n + c.items.length, 0);

	return (
		<div class="flex flex-col flex-1 min-h-0 overflow-hidden">
			{/* Header */}
			<div class="flex items-center justify-between px-6 py-5 border-b border-border flex-shrink-0">
				<div>
					<h1 class="text-[22px] font-black text-foreground leading-tight">Public Roadmap</h1>
					<p class="text-[13px] text-muted-foreground mt-0.5">Track what we're building.</p>
				</div>
				<div class="flex items-center gap-6">
					<div class="text-right">
						<div class="text-[30px] font-black text-foreground tabular-nums leading-none">
							{data.loading ? "—" : planned()}
						</div>
						<div class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase mt-0.5">Planned</div>
					</div>
					<div class="w-px h-10 bg-border" />
					<div class="text-right">
						<div class="text-[30px] font-black text-primary tabular-nums leading-none">
							{data.loading ? "—" : shipped()}
						</div>
						<div class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase mt-0.5">Shipped</div>
					</div>
				</div>
			</div>

			{/* Board */}
			<div class="flex-1 overflow-x-auto overflow-y-hidden">
				<div class="flex h-full" style="min-width: max-content">
					<For each={columns()}>
						{(col) => (
							<div class="flex flex-col w-[290px] border-r border-border last:border-r-0 min-h-0">
								{/* Column header */}
								<div class="flex items-center gap-2 px-4 py-3 border-b border-border flex-shrink-0">
									<div class={`w-2 h-2 rounded-full flex-shrink-0 ${col.dot}`} />
									<span class={`text-[13px] font-semibold ${col.text}`}>{col.label}</span>
									<span class="ml-auto text-[11px] font-bold text-muted-foreground bg-secondary rounded-full px-2 py-0.5 tabular-nums">
										{data.loading ? "·" : col.items.length}
									</span>
								</div>

								{/* Cards */}
								<div class="flex-1 overflow-y-auto min-h-0">
									<Show when={data.loading}>
										<ColumnSkeleton />
									</Show>
									<Show when={!data.loading && col.items.length === 0}>
										<div class="flex items-center justify-center py-12 text-[13px] text-muted-foreground/40">
											No items
										</div>
									</Show>
									<Show when={!data.loading && col.items.length > 0}>
										<div class="flex flex-col gap-2 p-3">
											<For each={col.items}>
												{(item) => <KanbanCard item={item} />}
											</For>
										</div>
									</Show>
								</div>
							</div>
						)}
					</For>
				</div>
			</div>
		</div>
	);
}
