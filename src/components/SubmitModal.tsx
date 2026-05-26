import { createEffect, createSignal, Show, For } from "solid-js";
import { Dialog, DialogContent } from "./index";
import { Button } from "./index";
import { Select, SelectItem, SelectPlaceholder } from "./index";
import { useSession } from "@/lib/auth-client";
import { createRequest, type RequestType, type RequestProduct } from "@/lib/api";
import { useSettingsContext } from "@/lib/settings";
import IconCheck from "~icons/lucide/check";
import IconSearch from "~icons/lucide/search";
import IconTrendingUp from "~icons/lucide/trending-up";
import IconLayers from "~icons/lucide/layers";
import IconSend from "~icons/lucide/send";

const typeConfig: Record<RequestType, { verb: string; noun: string; desc: string }> = {
	feature: {
		verb: "Request a",
		noun: "Feature",
		desc: "Got an idea that would make our products better? We read every submission and the community votes on what ships next.",
	},
	bug: {
		verb: "Report a",
		noun: "Bug",
		desc: "Found something broken? Describe the issue clearly and we'll prioritise fixes based on severity and impact.",
	},
	idea: {
		verb: "Suggest a",
		noun: "Product Idea",
		desc: "Have a big-picture idea for a new product or direction? Share it and let the community weigh in.",
	},
};

const tips = [
	{
		icon: IconCheck,
		title: "Be specific",
		body: "Describe exactly what you want to happen and why it would help.",
	},
	{
		icon: IconSearch,
		title: "Check for duplicates",
		body: "We'll show similar requests as you type — upvote those instead if they match.",
	},
	{
		icon: IconTrendingUp,
		title: "More votes = higher priority",
		body: "Popular requests get picked up first. Share it with your community to get more traction.",
	},
];

interface Props {
	open: boolean;
	defaultType?: RequestType;
	onClose: () => void;
	onSuccess?: (id: number) => void;
}

export default function SubmitModal(props: Props) {
	const session = useSession();
	const isAuthed = () => !!session()?.data?.user;
	const { settings } = useSettingsContext();

	const [type, setType] = createSignal<RequestType>(props.defaultType ?? "feature");
	createEffect(() => { if (props.open) setType(props.defaultType ?? "feature"); });
	const [product, setProduct] = createSignal<string>("");
	const [title, setTitle] = createSignal("");
	const [description, setDescription] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [loading, setLoading] = createSignal(false);

	const cfg = () => typeConfig[type()];

	async function handleSubmit(e: Event) {
		e.preventDefault();
		setError(null);

		if (!product()) { setError("Please select a product"); return; }
		if (title().trim().length < 3) { setError("Title must be at least 3 characters"); return; }
		if (description().trim().length < 20) { setError("Description must be at least 20 characters"); return; }

		setLoading(true);
		try {
			const result = await createRequest({
				type: type(),
				product: product() as RequestProduct,
				title: title().trim(),
				description: description().trim(),
			});
			// Reset form
			setProduct(""); setTitle(""); setDescription(""); setError(null);
			props.onSuccess?.(result.id);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Something went wrong");
		} finally {
			setLoading(false);
		}
	}

	return (
		<Dialog open={props.open} onOpenChange={(d) => !d.open && props.onClose()}>
			<DialogContent class="max-w-[820px] w-full p-0 overflow-hidden">
				<div class="flex min-h-[520px]">
					{/* Left panel */}
					<div class="w-72 flex-shrink-0 bg-card border-r border-border p-8 flex flex-col">
						<div class="mb-6">
							<div class="w-10 h-10 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center mb-5">
								<IconLayers class="h-5 w-5 text-primary" />
							</div>
							<p class="text-[22px] font-bold text-foreground leading-tight">
								{cfg().verb}{" "}
								<span class="text-primary">{cfg().noun}</span>
							</p>
						</div>

						<p class="text-[13px] text-muted-foreground leading-relaxed mb-6">
							{cfg().desc}
						</p>

						<div class="border-t border-border my-4" />

						<div class="flex flex-col gap-4">
							<For each={tips}>
								{(tip) => (
									<div class="flex gap-3">
										<div class="mt-0.5 flex-shrink-0 w-5 h-5 rounded bg-primary/15 flex items-center justify-center">
											<tip.icon class="h-3 w-3 text-primary" />
										</div>
										<div>
											<p class="text-[13px] font-semibold text-foreground">{tip.title}</p>
											<p class="text-[12px] text-muted-foreground leading-snug">{tip.body}</p>
										</div>
									</div>
								)}
							</For>
						</div>
					</div>

					{/* Right panel — form */}
					<form onSubmit={handleSubmit} class="flex-1 flex flex-col p-8 gap-5">
						<Show when={!isAuthed()}>
							<div class="flex flex-col items-center justify-center flex-1 gap-3 text-center">
								<p class="text-muted-foreground text-sm">Sign in to submit a request.</p>
							</div>
						</Show>

						<Show when={isAuthed()}>
							{/* Product */}
							<div class="flex flex-col gap-1.5">
								<label class="flex items-center gap-2 text-[13px] font-semibold text-foreground">
									Product
									<span class="text-[10px] font-bold text-muted-foreground border border-border rounded px-1.5 py-0.5">REQUIRED</span>
								</label>
								<Select
									value={product() ? [product()] : []}
									onValueChange={(d) => setProduct(d.value[0] ?? "")}
								>
									<SelectPlaceholder>— Select a product —</SelectPlaceholder>
									<For each={settings().products}>
										{(p) => <SelectItem value={p.value}>{p.label}</SelectItem>}
									</For>
								</Select>
								<p class="text-[12px] text-muted-foreground">Which product is this {type()} for?</p>
							</div>

							{/* Title */}
							<div class="flex flex-col gap-1.5">
								<label class="flex items-center gap-2 text-[13px] font-semibold text-foreground">
									Title
									<span class="text-[10px] font-bold text-muted-foreground border border-border rounded px-1.5 py-0.5">REQUIRED</span>
								</label>
								<input
									class="input"
									placeholder={
										type() === "feature"
											? "e.g. Add dark mode to the CAD dashboard"
											: type() === "bug"
												? "e.g. Dispatch panel crashes on Firefox"
												: "e.g. Integrate tRadio with CAD dispatch"
									}
									value={title()}
									onInput={(e) => setTitle(e.currentTarget.value)}
									maxLength={200}
								/>
								<p class="text-[12px] text-muted-foreground">Keep it short and specific — one {type()} per request.</p>
							</div>

							{/* Description */}
							<div class="flex flex-col gap-1.5 flex-1">
								<label class="flex items-center gap-2 text-[13px] font-semibold text-foreground">
									Description
									<span class="text-[10px] font-bold text-muted-foreground border border-border rounded px-1.5 py-0.5">REQUIRED</span>
								</label>
								<textarea
									class="input resize-none flex-1 min-h-[140px]"
									placeholder="What problem does this solve? How should it work? Any examples from other tools?"
									value={description()}
									onInput={(e) => setDescription(e.currentTarget.value)}
									maxLength={5000}
								/>
								<p class="text-[12px] text-muted-foreground">Minimum 20 characters. More detail = more votes.</p>
							</div>

							<Show when={error()}>
								<p class="text-[13px] text-destructive">{error()}</p>
							</Show>

							<div class="flex items-center justify-end gap-3 pt-1">
								<button
									type="button"
									onClick={props.onClose}
									class="text-[13px] text-muted-foreground hover:text-foreground transition-colors"
								>
									Cancel
								</button>
								<Button type="submit" loading={loading()} class="gap-1.5">
									<IconSend class="h-4 w-4" />
									Submit Request
								</Button>
							</div>
						</Show>
					</form>
				</div>
			</DialogContent>
		</Dialog>
	);
}
