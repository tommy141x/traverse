import {
  createEffect,
  createResource,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { Button } from "@/components";
import RequestCard from "@/components/RequestCard";
import SubmitModal from "@/components/SubmitModal";
import { fetchRequests, fetchStats, type RequestType } from "@/lib/api";
import { Select, SelectItem, SelectPlaceholder } from "@/components";
import { useSettingsContext } from "@/lib/settings";
import IconSearch from "~icons/lucide/search";
import IconPlus from "~icons/lucide/plus";
import IconAlertCircle from "~icons/lucide/alert-circle";
import IconLightbulb from "~icons/lucide/lightbulb";
import IconActivity from "~icons/lucide/activity";
import IconBug from "~icons/lucide/bug";
import IconLayers from "~icons/lucide/layers";

const TYPE_TABS = [
  { value: "all", label: "All" },
  { value: "feature", label: "Features" },
  { value: "bug", label: "Bugs" },
  { value: "idea", label: "Ideas" },
] as const;

const SECTION_META: Record<string, { label: string; Icon: any }> = {
  feature: { label: "FEATURE REQUESTS", Icon: IconActivity },
  bug: { label: "BUG REPORTS", Icon: IconBug },
  idea: { label: "PRODUCT IDEAS", Icon: IconLightbulb },
};

interface FeedProps {
  defaultType?: RequestType;
}

export default function Feed(props: FeedProps) {
  const { settings } = useSettingsContext();

  const [typeFilter, setTypeFilter] = createSignal<string>(
    props.defaultType ?? "all",
  );
  const [statusFilter, setStatusFilter] = createSignal("all");
  const [productFilter, setProductFilter] = createSignal("all");
  const [sortBy, setSortBy] = createSignal("latest");
  const [search, setSearch] = createSignal("");
  const [debouncedQ, setDebouncedQ] = createSignal("");
  const [submitOpen, setSubmitOpen] = createSignal(false);
  const [submitType, setSubmitType] = createSignal<RequestType>("feature");

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(() => {
    const q = search();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => setDebouncedQ(q), 300);
  });
  onCleanup(() => clearTimeout(searchTimer));

  const excludeKanban = () =>
    settings().kanbanColumns.filter(c => c.isDone).map(c => c.value).join(",") || undefined;

  const queryParams = () => ({
    type: typeFilter() === "all" ? undefined : typeFilter(),
    status: statusFilter() === "all" ? undefined : statusFilter(),
    product: productFilter() === "all" ? undefined : productFilter(),
    q: debouncedQ() || undefined,
    sort: sortBy(),
    excludeKanban: excludeKanban(),
  });

  const [requests, { refetch }] = createResource(queryParams, fetchRequests);
  const [stats] = createResource(fetchStats);

  function openSubmit(type: RequestType) {
    setSubmitType(type);
    setSubmitOpen(true);
  }

  const grouped = () => {
    const items = requests() ?? [];
    if (typeFilter() !== "all") return null;
    const features = items.filter((r) => r.type === "feature");
    const bugs = items.filter((r) => r.type === "bug");
    const ideas = items.filter((r) => r.type === "idea");
    return [
      ...(features.length
        ? [{ type: "feature" as const, items: features }]
        : []),
      ...(bugs.length ? [{ type: "bug" as const, items: bugs }] : []),
      ...(ideas.length ? [{ type: "idea" as const, items: ideas }] : []),
    ];
  };

  return (
    <div class="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* ── Hero ── */}
      <div class="relative flex-shrink-0 px-8 pt-8 pb-7 overflow-hidden border-b border-border">
        <div
          class="absolute inset-0 pointer-events-none"
          style="background: radial-gradient(ellipse 70% 120% at -5% -20%, hsl(var(--primary) / 0.13) 0%, transparent 60%)"
        />
        <div class="relative flex items-center justify-between gap-8">
          {/* Left */}
          <div class="min-w-0">
            <div class="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 mb-4">
              <div class="w-1.5 h-1.5 rounded-full bg-primary" />
              <span class="text-[10px] font-bold tracking-widest text-primary uppercase">
                Product Feedback
              </span>
            </div>
            <h1 class="text-[36px] font-black text-foreground leading-[1.1] mb-2">
              Shape the future of
              <br />
              <span class="text-primary">{settings().orgName}</span>
            </h1>
            <p class="text-[13px] text-muted-foreground mb-5 max-w-[300px] leading-relaxed">
              Submit feature requests, report bugs, and vote on what matters
              most to you.
            </p>
            <div class="flex items-center gap-2.5 flex-wrap">
              <Button onClick={() => openSubmit("feature")} class="gap-1.5">
                <IconPlus class="h-4 w-4" />
                Request Feature
              </Button>
              <Button
                variant="outline"
                onClick={() => openSubmit("bug")}
                class="gap-1.5"
              >
                <IconAlertCircle class="h-4 w-4" />
                Report Bug
              </Button>
              <Button
                variant="outline"
                onClick={() => openSubmit("idea")}
                class="gap-1.5"
              >
                <IconLightbulb class="h-4 w-4" />
                Suggest Product
              </Button>
            </div>
          </div>

          {/* Stats panel */}
          <div class="hidden xl:flex flex-shrink-0 rounded-xl border border-border bg-card overflow-hidden">
            <div class="flex flex-col items-center justify-center px-8 py-5 gap-1 border-r border-border">
              <span class="text-[34px] font-black text-primary leading-none tabular-nums">
                {stats()?.openRequests ?? 0}
              </span>
              <span class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase whitespace-nowrap">
                Open Requests
              </span>
            </div>
            <div class="flex flex-col items-center justify-center px-8 py-5 gap-1 border-r border-border">
              <span class="text-[34px] font-black text-primary leading-none tabular-nums">
                {stats()?.openBugs ?? 0}
              </span>
              <span class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase whitespace-nowrap">
                Open Bugs
              </span>
            </div>
            <div class="flex flex-col items-center justify-center px-8 py-5 gap-1 border-r border-border">
              <span class="text-[34px] font-black text-primary leading-none tabular-nums">
                {stats()?.openIdeas ?? 0}
              </span>
              <span class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase whitespace-nowrap">
                Open Ideas
              </span>
            </div>
            <div class="flex flex-col items-center justify-center px-8 py-5 gap-1">
              <span class="text-[34px] font-black text-primary leading-none tabular-nums">
                {stats()?.inProgress ?? 0}
              </span>
              <span class="text-[10px] font-bold tracking-widest text-muted-foreground uppercase whitespace-nowrap">
                In Progress
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Filter bar ── */}
      <div class="flex items-center gap-3 px-6 py-3 border-b border-border flex-shrink-0">
        {/* Search */}
        <div class="relative flex-1 min-w-[220px] max-w-sm">
          <IconSearch class="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            placeholder="Search all feedback..."
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
            class="input h-9 pl-9 text-[13px]"
          />
        </div>

        {/* Type tabs */}
        <div class="flex items-center gap-0.5 bg-secondary rounded-lg p-1 flex-shrink-0">
          <For each={TYPE_TABS}>
            {(tab) => (
              <button
                type="button"
                onClick={() => setTypeFilter(tab.value)}
                class={`px-3 py-1 rounded-md text-[13px] font-medium transition-colors duration-150 ${
                  typeFilter() === tab.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            )}
          </For>
        </div>

        {/* Product */}
        <Select
          value={[productFilter()]}
          onValueChange={(d) => setProductFilter(d.value[0] ?? "all")}
          size="sm"
          variant="outline"
          class="w-36"
        >
          <SelectPlaceholder>All Products</SelectPlaceholder>
          <SelectItem value="all">All Products</SelectItem>
          <For each={settings().products}>
            {(p) => <SelectItem value={p.value}>{p.label}</SelectItem>}
          </For>
        </Select>

        {/* Sort */}
        <Select
          value={[sortBy()]}
          onValueChange={(d) => setSortBy(d.value[0] ?? "latest")}
          size="sm"
          variant="outline"
          class="w-28"
        >
          <SelectPlaceholder>Sort</SelectPlaceholder>
          <SelectItem value="latest">Latest</SelectItem>
          <SelectItem value="top">Top</SelectItem>
          <SelectItem value="oldest">Oldest</SelectItem>
        </Select>

        {/* Status */}
        <Select
          value={[statusFilter()]}
          onValueChange={(d) => setStatusFilter(d.value[0] ?? "all")}
          size="sm"
          variant="outline"
          class="w-32"
        >
          <SelectPlaceholder>Status</SelectPlaceholder>
          <SelectItem value="all">All Status</SelectItem>
          <For each={settings().requestStatuses}>
            {(s) => <SelectItem value={s.value}>{s.label}</SelectItem>}
          </For>
        </Select>
      </div>

      {/* ── Content ── */}
      <div class="flex-1 overflow-auto px-6 py-5">
        <Show when={requests.loading}>
          <div class="flex flex-col gap-2">
            <For each={[0, 1, 2, 3, 4]}>
              {() => (
                <div class="h-[104px] rounded-lg border border-border bg-card animate-pulse" />
              )}
            </For>
          </div>
        </Show>

        <Show when={requests.error}>
          <div class="flex items-center justify-center py-16 text-sm text-destructive">
            Failed to load requests
          </div>
        </Show>

        <Show
          when={
            !requests.loading &&
            !requests.error &&
            (requests()?.length ?? 0) === 0
          }
        >
          <div class="flex flex-col items-center justify-center py-20 text-center gap-2">
            <p class="text-[15px] font-medium text-foreground">
              No requests found
            </p>
            <p class="text-[13px] text-muted-foreground">
              Try adjusting your filters or be the first to submit one.
            </p>
          </div>
        </Show>

        {/* Grouped display (all types) */}
        <Show when={!requests.loading && grouped() && grouped()!.length > 0}>
          <div class="flex flex-col gap-8">
            <For each={grouped()!}>
              {(group) => {
                const meta = SECTION_META[group.type];
                return (
                  <div>
                    <div class="flex items-center gap-2 mb-3">
                      <meta.Icon class="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                      <span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">
                        {meta.label}
                      </span>
                      <div class="flex-1 h-px bg-border" />
                    </div>
                    <div class="flex flex-col gap-2">
                      <For each={group.items}>
                        {(req) => <RequestCard request={req} />}
                      </For>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>

        {/* Flat display (single type filtered) */}
        <Show
          when={
            !requests.loading &&
            grouped() === null &&
            (requests()?.length ?? 0) > 0
          }
        >
          <div class="flex flex-col gap-2">
            <For each={requests()!}>
              {(req) => <RequestCard request={req} />}
            </For>
          </div>
        </Show>
      </div>

      <SubmitModal
        open={submitOpen()}
        defaultType={submitType()}
        onClose={() => setSubmitOpen(false)}
        onSuccess={() => {
          setSubmitOpen(false);
          refetch();
        }}
      />
    </div>
  );
}
