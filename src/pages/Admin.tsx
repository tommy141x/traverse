import { createEffect, createResource, createSignal, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { Button } from "@/components";
import { useSession } from "@/lib/auth-client";
import {
	useSettingsContext, adminSaveSettings, DEFAULT_SETTINGS,
	hexToHslChannels, hslChannelsToHex, COLOR_OPTIONS, KANBAN_COLORS, toSlug,
	type AppSettings, type ProductConfig, type StatusConfig, type KanbanColumnConfig,
	type EmailConfig, type DiscordConfig, type GiteaConfig,
} from "@/lib/settings";
import {
	fetchMembers, fetchInvitations, sendInvitation, cancelInvitation, removeMember, updateMemberRole,
	fetchAdminLabels, createLabel, deleteLabel, updateLabel,
	adminRegisterGiteaWebhook, adminDeleteGiteaWebhook,
	type OrgMember, type Invitation, type Label,
} from "@/lib/api";
import { formatTimeAgo } from "@/lib/utils";
import IconPalette from "~icons/lucide/palette";
import IconPackage from "~icons/lucide/package";
import IconTag from "~icons/lucide/tag";
import IconLayout from "~icons/lucide/layout";
import IconMail from "~icons/lucide/mail";
import IconWebhook from "~icons/lucide/webhook";
import IconUsers from "~icons/lucide/users";
import IconPlus from "~icons/lucide/plus";
import IconTrash from "~icons/lucide/trash-2";
import IconGripVertical from "~icons/lucide/grip-vertical";
import IconCheck from "~icons/lucide/check";
import IconShield from "~icons/lucide/shield";
import IconCopy from "~icons/lucide/copy";
import IconX from "~icons/lucide/x";
import IconGitBranch from "~icons/lucide/git-branch";
import IconExternalLink from "~icons/lucide/external-link";

type TabId = "branding" | "products" | "statuses" | "workflow" | "email" | "discord" | "gitea" | "members" | "labels";

const TABS: { id: TabId; label: string; icon: any; description: string }[] = [
	{ id: "branding",  label: "Branding",        icon: IconPalette, description: "Logo, name, and accent color." },
	{ id: "products",  label: "Products",         icon: IconPackage, description: "Manage the products users submit feedback for." },
	{ id: "statuses",  label: "Statuses",         icon: IconTag,     description: "Configure how requests are triaged." },
	{ id: "workflow",  label: "Workflow",         icon: IconLayout,  description: "Configure your roadmap board columns." },
	{ id: "email",     label: "Email",            icon: IconMail,    description: "SMTP for notifications and invitations." },
	{ id: "discord",   label: "Discord",          icon: IconWebhook,   description: "Post events to a Discord channel." },
	{ id: "gitea",     label: "Gitea",            icon: IconGitBranch, description: "Sync requests to Gitea issues." },
	{ id: "members",   label: "Members",          icon: IconUsers,     description: "Manage team members and invitations." },
	{ id: "labels",    label: "Labels",           icon: IconTag,     description: "Create labels to tag requests." },
];

const HAS_SAVE_BAR: TabId[] = ["branding", "products", "statuses", "workflow", "email", "discord", "gitea"];

function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={props.checked}
			onClick={() => props.onChange(!props.checked)}
			class={`relative inline-flex h-[22px] w-10 items-center rounded-full transition-colors flex-shrink-0 ${props.checked ? "bg-primary" : "bg-input border border-border"}`}
		>
			<span
				class={`inline-block h-[17px] w-[17px] transform rounded-full shadow-sm transition-transform ${
					props.checked ? "translate-x-[21px] bg-white" : "translate-x-[2px] bg-muted-foreground/50"
				}`}
			/>
		</button>
	);
}

function ValueBadge(props: { value: string }) {
	return (
		<code class="inline-block px-2 py-0.5 rounded bg-secondary border border-border text-[11px] text-muted-foreground font-mono flex-shrink-0 max-w-[120px] truncate" title={props.value}>
			{props.value}
		</code>
	);
}

function SectionHeader(props: { title: string; description: string }) {
	return (
		<div class="mb-6">
			<h2 class="text-[18px] font-bold text-foreground leading-tight">{props.title}</h2>
			<p class="text-[13px] text-muted-foreground mt-1 leading-relaxed">{props.description}</p>
		</div>
	);
}

function FieldGroup(props: { label: string; hint?: string; children: any }) {
	return (
		<div class="flex flex-col gap-1.5">
			<label class="text-[13px] font-semibold text-foreground">{props.label}</label>
			{props.children}
			<Show when={props.hint}>
				<p class="text-[12px] text-muted-foreground">{props.hint}</p>
			</Show>
		</div>
	);
}

function makeDragHandlers<T>(getList: () => T[], setList: (v: T[]) => void) {
	let from: number | null = null;
	return {
		onDragStart(_e: DragEvent, idx: number) { from = idx; },
		onDragEnd() { from = null; },
		onDragOver(e: DragEvent) { e.preventDefault(); },
		onDrop(e: DragEvent, toIdx: number) {
			e.preventDefault();
			if (from === null || from === toIdx) return;
			const arr = [...getList()];
			const [item] = arr.splice(from, 1);
			arr.splice(toIdx, 0, item);
			setList(arr);
			from = null;
		},
	};
}

export default function Admin() {
	const session = useSession();
	const navigate = useNavigate();
	const isAdmin = () => (session()?.data?.user as { role?: string } | undefined)?.role === "admin";

	createEffect(() => {
		if (session() && !(session() as any)?.isPending && !isAdmin()) {
			navigate("/features", { replace: true });
		}
	});

	const { refetch: refetchGlobal } = useSettingsContext();

	const [serverSettings, { refetch: refetchServerSettings }] = createResource(async () => {
		const res = await fetch("/api/admin/settings");
		if (!res.ok) return DEFAULT_SETTINGS;
		return res.json() as Promise<AppSettings>;
	});

	const [tab, setTab] = createSignal<TabId>("branding");

	// ── Branding
	const [orgName, setOrgName] = createSignal(DEFAULT_SETTINGS.orgName);
	const [orgLogo, setOrgLogo] = createSignal("");
	const [accentHex, setAccentHex] = createSignal("");

	// ── Products
	const [products, setProducts] = createSignal<ProductConfig[]>(DEFAULT_SETTINGS.products);

	// ── Statuses
	const [requestStatuses, setRequestStatuses] = createSignal<StatusConfig[]>(DEFAULT_SETTINGS.requestStatuses);

	// ── Kanban columns
	const [kanbanColumns, setKanbanColumns] = createSignal<KanbanColumnConfig[]>(DEFAULT_SETTINGS.kanbanColumns);

	// ── Email
	const [emailEnabled, setEmailEnabled] = createSignal(false);
	const [emailHost, setEmailHost] = createSignal("");
	const [emailPort, setEmailPort] = createSignal("587");
	const [emailSecure, setEmailSecure] = createSignal(false);
	const [emailUser, setEmailUser] = createSignal("");
	const [emailPass, setEmailPass] = createSignal("");
	const [emailFromEmail, setEmailFromEmail] = createSignal("");
	const [emailFromName, setEmailFromName] = createSignal("");

	// ── Gitea
	const [giteaEnabled, setGiteaEnabled] = createSignal(false);
	const [giteaBaseUrl, setGiteaBaseUrl] = createSignal("");
	const [giteaToken, setGiteaToken] = createSignal("");
	const [giteaOwner, setGiteaOwner] = createSignal("");
	const [giteaRepo, setGiteaRepo] = createSignal("");
	const [giteaAutoCreate, setGiteaAutoCreate] = createSignal(true);
	const [giteaSyncLabels, setGiteaSyncLabels] = createSignal(true);
	const [giteaCloseOnDenied, setGiteaCloseOnDenied] = createSignal(true);
	const [giteaReopenOnReopen, setGiteaReopenOnReopen] = createSignal(true);
	const [giteaWebhookSecret, setGiteaWebhookSecret] = createSignal("");
	const [giteaWebhookId, setGiteaWebhookId] = createSignal<number | null>(null);
	const [giteaWebhookLoading, setGiteaWebhookLoading] = createSignal(false);

	// ── Discord
	const [discordEnabled, setDiscordEnabled] = createSignal(false);
	const [discordWebhookUrl, setDiscordWebhookUrl] = createSignal("");
	const [discordNewRequest, setDiscordNewRequest] = createSignal(true);
	const [discordStatusChange, setDiscordStatusChange] = createSignal(true);
	const [discordNewComment, setDiscordNewComment] = createSignal(false);

	createEffect(() => {
		const s = serverSettings();
		if (!s) return;
		setOrgName(s.orgName);
		setOrgLogo(s.orgLogo ?? "");
		setAccentHex(s.accentColor ? hslChannelsToHex(s.accentColor) : "");
		setProducts(s.products);
		setRequestStatuses(s.requestStatuses);
		setKanbanColumns(s.kanbanColumns);

		const e = s.email;
		if (e) {
			setEmailEnabled(e.enabled);
			setEmailHost(e.host);
			setEmailPort(String(e.port));
			setEmailSecure(e.secure);
			setEmailUser(e.user);
			setEmailPass(e.pass ?? "");
			setEmailFromEmail(e.fromEmail);
			setEmailFromName(e.fromName);
		}

		const d = s.discord;
		if (d) {
			setDiscordEnabled(d.enabled);
			setDiscordWebhookUrl(d.webhookUrl);
			setDiscordNewRequest(d.events.newRequest);
			setDiscordStatusChange(d.events.statusChange);
			setDiscordNewComment(d.events.newComment);
		}

		const g = s.gitea;
		if (g) {
			setGiteaEnabled(g.enabled);
			setGiteaBaseUrl(g.baseUrl);
			setGiteaOwner(g.owner);
			setGiteaRepo(g.repo);
			setGiteaAutoCreate(g.autoCreate);
			setGiteaSyncLabels(g.syncLabels);
			setGiteaCloseOnDenied(g.closeOnDenied);
			setGiteaReopenOnReopen(g.reopenOnReopen);
			setGiteaWebhookId(g.webhookId);
		}
	});

	// ── New item forms
	const [newProductLabel, setNewProductLabel] = createSignal("");
	const [newStatusLabel, setNewStatusLabel] = createSignal("");
	const [newStatusIsResolved, setNewStatusIsResolved] = createSignal(false);
	const [newColumnLabel, setNewColumnLabel] = createSignal("");
	const [newColumnColor, setNewColumnColor] = createSignal("default");
	const [newColumnIsDone, setNewColumnIsDone] = createSignal(false);

	// ── Save
	const [saving, setSaving] = createSignal(false);
	const [saveStatus, setSaveStatus] = createSignal<"idle" | "saved" | "error">("idle");

	async function save() {
		setSaving(true);
		setSaveStatus("idle");
		try {
			const emailConfig: EmailConfig | null = emailHost().trim()
				? {
					enabled: emailEnabled(),
					host: emailHost().trim(),
					port: Number(emailPort()) || 587,
					secure: emailSecure(),
					user: emailUser().trim(),
					pass: emailPass(),
					fromEmail: emailFromEmail().trim(),
					fromName: emailFromName().trim(),
				}
				: null;

			const discordConfig: DiscordConfig | null = discordWebhookUrl().trim()
				? {
					enabled: discordEnabled(),
					webhookUrl: discordWebhookUrl().trim(),
					events: {
						newRequest: discordNewRequest(),
						statusChange: discordStatusChange(),
						newComment: discordNewComment(),
					},
				}
				: null;

			const giteaConfig: GiteaConfig | null = giteaBaseUrl().trim()
				? {
					enabled: giteaEnabled(),
					baseUrl: giteaBaseUrl().trim(),
					token: giteaToken(),
					owner: giteaOwner().trim(),
					repo: giteaRepo().trim(),
					autoCreate: giteaAutoCreate(),
					syncLabels: giteaSyncLabels(),
					closeOnDenied: giteaCloseOnDenied(),
					reopenOnReopen: giteaReopenOnReopen(),
					webhookSecret: giteaWebhookSecret(),
					webhookId: giteaWebhookId(),
				}
				: null;

			const data: AppSettings = {
				orgName: orgName().trim() || DEFAULT_SETTINGS.orgName,
				orgLogo: orgLogo().trim() || null,
				accentColor: accentHex() ? hexToHslChannels(accentHex()) : null,
				products: products(),
				requestStatuses: requestStatuses(),
				kanbanColumns: kanbanColumns(),
				email: emailConfig,
				discord: discordConfig,
				gitea: giteaConfig,
			};
			await adminSaveSettings(data);
			setSaveStatus("saved");
			refetchGlobal();
			setTimeout(() => setSaveStatus("idle"), 3000);
		} catch {
			setSaveStatus("error");
		} finally {
			setSaving(false);
		}
	}

	async function handleRegisterWebhook() {
		setGiteaWebhookLoading(true);
		try {
			const result = await adminRegisterGiteaWebhook();
			setGiteaWebhookId(result.hookId);
			refetchServerSettings();
		} catch (err) {
			alert((err as Error).message ?? "Failed to register webhook");
		} finally {
			setGiteaWebhookLoading(false);
		}
	}

	async function handleUnregisterWebhook() {
		if (!confirm("Unregister this Gitea webhook?")) return;
		setGiteaWebhookLoading(true);
		try {
			await adminDeleteGiteaWebhook();
			setGiteaWebhookId(null);
			refetchServerSettings();
		} catch (err) {
			alert((err as Error).message ?? "Failed to unregister webhook");
		} finally {
			setGiteaWebhookLoading(false);
		}
	}

	// ── Drag helpers
	const productDrag = makeDragHandlers(() => products(), setProducts);
	const statusDrag = makeDragHandlers(() => requestStatuses(), setRequestStatuses);
	const columnDrag = makeDragHandlers(() => kanbanColumns(), setKanbanColumns);

	function updateProduct(idx: number, key: keyof ProductConfig, val: string) {
		setProducts(p => p.map((x, i) => i === idx ? { ...x, [key]: val } : x));
	}
	function updateStatus(idx: number, key: keyof StatusConfig, val: string | boolean) {
		setRequestStatuses(p => p.map((x, i) => i === idx ? { ...x, [key]: val } : x));
	}
	function updateColumn(idx: number, key: keyof KanbanColumnConfig, val: string | boolean) {
		setKanbanColumns(p => p.map((x, i) => i === idx ? { ...x, [key]: val } : x));
	}

	function addProduct() {
		const label = newProductLabel().trim();
		if (!label) return;
		setProducts(p => [...p, { value: toSlug(label), label }]);
		setNewProductLabel("");
	}
	function addStatus() {
		const label = newStatusLabel().trim();
		if (!label) return;
		setRequestStatuses(p => [...p, { value: toSlug(label), label, isResolved: newStatusIsResolved() }]);
		setNewStatusLabel("");
		setNewStatusIsResolved(false);
	}
	function addColumn() {
		const label = newColumnLabel().trim();
		if (!label) return;
		setKanbanColumns(p => [...p, { value: toSlug(label), label, isDone: newColumnIsDone(), color: newColumnColor() }]);
		setNewColumnLabel("");
		setNewColumnColor("default");
		setNewColumnIsDone(false);
	}

	const currentAccentPreview = () => {
		if (accentHex()) return accentHex();
		return typeof document !== "undefined"
			? hslChannelsToHex(getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "191 85% 50%")
			: "#00c8d6";
	};

	// ── Members
	const [members, { refetch: refetchMembers }] = createResource(
		() => tab() === "members",
		(active) => active ? fetchMembers() : null,
	);
	const [invitations, { refetch: refetchInvitations }] = createResource(
		() => tab() === "members",
		(active) => active ? fetchInvitations() : null,
	);
	const [inviteEmail, setInviteEmail] = createSignal("");
	const [inviteRole, setInviteRole] = createSignal("member");
	const [inviting, setInviting] = createSignal(false);
	const [inviteResult, setInviteResult] = createSignal<{ inviteUrl: string; emailSent: boolean } | null>(null);
	const [copiedInvite, setCopiedInvite] = createSignal(false);

	async function handleSendInvite() {
		const email = inviteEmail().trim();
		if (!email) return;
		setInviting(true);
		setInviteResult(null);
		try {
			const res = await sendInvitation(email, inviteRole());
			setInviteResult({ inviteUrl: res.inviteUrl, emailSent: res.emailSent });
			setInviteEmail("");
			refetchInvitations();
		} catch (err) {
			alert((err as Error).message ?? "Failed to send invitation");
		} finally {
			setInviting(false);
		}
	}

	async function handleCancelInvite(id: string) {
		if (!confirm("Cancel this invitation?")) return;
		await cancelInvitation(id);
		refetchInvitations();
	}

	async function handleUpdateRole(memberId: string, role: OrgMember["role"]) {
		const isElevation = role === "owner" || role === "admin";
		const isDemotion = role === "member";
		const msg = isElevation
			? `Grant this member the "${role}" role?`
			: isDemotion
				? "Remove this member's elevated access? They will become a regular member."
				: null;
		if (msg && !confirm(msg)) {
			refetchMembers(); // reset select to server value
			return;
		}
		await updateMemberRole(memberId, role);
		refetchMembers();
	}

	async function handleRemoveMember(memberId: string) {
		if (!confirm("Remove this member from the workspace?")) return;
		await removeMember(memberId);
		refetchMembers();
	}

	function copyInviteUrl(url: string) {
		navigator.clipboard.writeText(url).then(() => {
			setCopiedInvite(true);
			setTimeout(() => setCopiedInvite(false), 2000);
		});
	}

	// ── Labels
	const [allLabels, { refetch: refetchLabels }] = createResource(
		() => tab() === "labels",
		(active) => active ? fetchAdminLabels() : null,
	);
	const [newLabelName, setNewLabelName] = createSignal("");
	const [newLabelColor, setNewLabelColor] = createSignal("#6366f1");
	const [editingLabelId, setEditingLabelId] = createSignal<number | null>(null);
	const [editingLabelName, setEditingLabelName] = createSignal("");
	const [editingLabelColor, setEditingLabelColor] = createSignal("");
	const [labelSaving, setLabelSaving] = createSignal(false);

	async function handleAddLabel() {
		const name = newLabelName().trim();
		if (!name) return;
		setLabelSaving(true);
		try {
			await createLabel({ name, color: newLabelColor() });
			setNewLabelName("");
			setNewLabelColor("#6366f1");
			refetchLabels();
		} finally {
			setLabelSaving(false);
		}
	}

	async function handleDeleteLabel(id: number) {
		if (!confirm("Delete this label? It will be removed from all requests.")) return;
		await deleteLabel(id);
		refetchLabels();
	}

	async function handleSaveLabel(id: number) {
		await updateLabel(id, { name: editingLabelName(), color: editingLabelColor() });
		setEditingLabelId(null);
		refetchLabels();
	}

	function startEditLabel(label: Label) {
		setEditingLabelId(label.id);
		setEditingLabelName(label.name);
		setEditingLabelColor(label.color);
	}

	return (
		<Show when={isAdmin()} fallback={
			<div class="flex-1 flex items-center justify-center">
				<div class="h-5 w-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
			</div>
		}>
			<div class="flex flex-1 min-h-0 overflow-hidden">
				{/* ── Sidebar ── */}
				<aside class="w-[220px] flex-shrink-0 border-r border-border bg-card flex flex-col">
					<div class="px-5 py-4 border-b border-border flex items-center gap-2.5">
						<IconShield class="h-4 w-4 text-primary flex-shrink-0" />
						<span class="text-[14px] font-bold text-foreground">Admin Settings</span>
					</div>
					<nav class="flex flex-col py-2">
						<For each={TABS}>
							{(t) => (
								<button
									type="button"
									onClick={() => setTab(t.id)}
									class={`flex items-center gap-3 px-5 py-2.5 text-[13px] font-medium transition-colors w-full text-left ${
										tab() === t.id
											? "text-primary bg-primary/8 border-r-2 border-primary"
											: "text-muted-foreground hover:text-foreground hover:bg-accent"
									}`}
								>
									<t.icon class="h-[14px] w-[14px] flex-shrink-0" />
									{t.label}
								</button>
							)}
						</For>
					</nav>
				</aside>

				{/* ── Main area ── */}
				<div class="flex-1 flex flex-col min-h-0 overflow-hidden">
					<div class="flex-1 overflow-auto">
						<div class="max-w-[640px] px-8 py-8">

							{/* BRANDING */}
							<Show when={tab() === "branding"}>
								<SectionHeader title="Branding" description="Customize how your feedback portal looks to users." />
								<div class="flex flex-col gap-6">
									<FieldGroup label="Organization Name" hint="Displayed in the navbar and page headings.">
										<input
											class="input"
											value={orgName()}
											onInput={(e) => setOrgName(e.currentTarget.value)}
											maxLength={100}
											placeholder="TIMMYG Studios"
										/>
									</FieldGroup>

									<FieldGroup label="Organization Logo" hint="Paste a URL to a square image. Shown in the navbar instead of the default icon.">
										<input
											class="input"
											type="url"
											value={orgLogo()}
											onInput={(e) => setOrgLogo(e.currentTarget.value)}
											placeholder="https://example.com/logo.png"
										/>
										<Show when={orgLogo()}>
											<div class="flex items-center gap-3 mt-2 p-3 rounded-lg border border-border bg-secondary/50">
												<img
													src={orgLogo()}
													alt="Logo preview"
													class="w-8 h-8 rounded object-cover flex-shrink-0"
													onError={(e) => (e.currentTarget.style.display = "none")}
												/>
												<span class="text-[12px] text-muted-foreground truncate">{orgLogo()}</span>
											</div>
										</Show>
									</FieldGroup>

									<FieldGroup label="Accent Color" hint="Overrides the primary brand color. Clear to revert to default.">
										<div class="flex items-center gap-3">
											<input
												type="color"
												value={currentAccentPreview()}
												onInput={(e) => setAccentHex(e.currentTarget.value)}
												class="h-10 w-14 rounded-md cursor-pointer border border-border bg-background p-0.5 flex-shrink-0"
											/>
											<Show
												when={accentHex()}
												fallback={<span class="text-[13px] text-muted-foreground italic">Default</span>}
											>
												<code class="text-[13px] font-mono text-foreground">{accentHex()}</code>
												<button
													type="button"
													onClick={() => setAccentHex("")}
													class="text-[12px] text-muted-foreground hover:text-foreground transition-colors ml-auto"
												>
													Reset to default
												</button>
											</Show>
										</div>
									</FieldGroup>
								</div>
							</Show>

							{/* PRODUCTS */}
							<Show when={tab() === "products"}>
								<SectionHeader title="Products" description="Products users associate their feedback with. Drag to reorder." />
								<div class="flex flex-col gap-1 mb-3">
									<For each={products()}>
										{(product, idx) => (
											<div
												draggable="true"
												onDragStart={(e) => productDrag.onDragStart(e, idx())}
												onDragEnd={() => productDrag.onDragEnd()}
												onDragOver={(e) => productDrag.onDragOver(e)}
												onDrop={(e) => productDrag.onDrop(e, idx())}
												class="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card group hover:border-border/60 transition-colors"
											>
												<IconGripVertical class="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground cursor-grab flex-shrink-0" />
												<input
													class="flex-1 bg-transparent text-[13px] text-foreground outline-none min-w-0 placeholder:text-muted-foreground"
													value={product.label}
													onInput={(e) => updateProduct(idx(), "label", e.currentTarget.value)}
													placeholder="Product name"
												/>
												<ValueBadge value={product.value} />
												<button
													type="button"
													onClick={() => setProducts(p => p.filter((_, i) => i !== idx()))}
													class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
												>
													<IconTrash class="h-3.5 w-3.5" />
												</button>
											</div>
										)}
									</For>
								</div>
								<div class="flex gap-2">
									<input
										class="input flex-1 text-[13px]"
										placeholder="New product name..."
										value={newProductLabel()}
										onInput={(e) => setNewProductLabel(e.currentTarget.value)}
										onKeyDown={(e) => e.key === "Enter" && addProduct()}
									/>
									<Button size="sm" variant="outline" onClick={addProduct} class="gap-1.5 flex-shrink-0">
										<IconPlus class="h-3.5 w-3.5" />
										Add
									</Button>
								</div>
								<Show when={newProductLabel()}>
									<p class="text-[11px] text-muted-foreground mt-1.5">
										Internal key: <code class="font-mono">{toSlug(newProductLabel())}</code>
									</p>
								</Show>
							</Show>

							{/* REQUEST STATUSES */}
							<Show when={tab() === "statuses"}>
								<SectionHeader
									title="Request Statuses"
									description='Configure how requests are triaged. "Resolved" statuses hide items from the default feed. Drag to reorder.'
								/>
								<div class="flex flex-col gap-1 mb-3">
									<For each={requestStatuses()}>
										{(status, idx) => (
											<div
												draggable="true"
												onDragStart={(e) => statusDrag.onDragStart(e, idx())}
												onDragEnd={() => statusDrag.onDragEnd()}
												onDragOver={(e) => statusDrag.onDragOver(e)}
												onDrop={(e) => statusDrag.onDrop(e, idx())}
												class="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card group hover:border-border/60 transition-colors"
											>
												<IconGripVertical class="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground cursor-grab flex-shrink-0" />
												<input
													class="flex-1 bg-transparent text-[13px] text-foreground outline-none min-w-0 placeholder:text-muted-foreground"
													value={status.label}
													onInput={(e) => updateStatus(idx(), "label", e.currentTarget.value)}
													placeholder="Status name"
												/>
												<ValueBadge value={status.value} />
												<div class="flex items-center gap-2 flex-shrink-0">
													<span class="text-[11px] text-muted-foreground">Resolved</span>
													<Toggle checked={status.isResolved} onChange={(v) => updateStatus(idx(), "isResolved", v)} />
												</div>
												<button
													type="button"
													onClick={() => setRequestStatuses(p => p.filter((_, i) => i !== idx()))}
													class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
												>
													<IconTrash class="h-3.5 w-3.5" />
												</button>
											</div>
										)}
									</For>
								</div>
								<div class="flex gap-2 items-center">
									<input
										class="input flex-1 text-[13px]"
										placeholder="New status name..."
										value={newStatusLabel()}
										onInput={(e) => setNewStatusLabel(e.currentTarget.value)}
										onKeyDown={(e) => e.key === "Enter" && addStatus()}
									/>
									<div class="flex items-center gap-1.5 flex-shrink-0 text-[12px] text-muted-foreground">
										<span>Resolved</span>
										<Toggle checked={newStatusIsResolved()} onChange={setNewStatusIsResolved} />
									</div>
									<Button size="sm" variant="outline" onClick={addStatus} class="gap-1.5 flex-shrink-0">
										<IconPlus class="h-3.5 w-3.5" />
										Add
									</Button>
								</div>
								<Show when={newStatusLabel()}>
									<p class="text-[11px] text-muted-foreground mt-1.5">
										Internal key: <code class="font-mono">{toSlug(newStatusLabel())}</code>
									</p>
								</Show>
							</Show>

							{/* KANBAN WORKFLOW */}
							<Show when={tab() === "workflow"}>
								<SectionHeader
									title="Workflow"
									description='"Done column" stages represent completed work and hide items from the default feed. Drag to reorder.'
								/>
								<div class="flex flex-col gap-1 mb-3">
									<For each={kanbanColumns()}>
										{(col, idx) => {
											const colorEntry = () => KANBAN_COLORS[col.color] ?? KANBAN_COLORS.default;
											return (
												<div
													draggable="true"
													onDragStart={(e) => columnDrag.onDragStart(e, idx())}
													onDragEnd={() => columnDrag.onDragEnd()}
													onDragOver={(e) => columnDrag.onDragOver(e)}
													onDrop={(e) => columnDrag.onDrop(e, idx())}
													class="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card group hover:border-border/60 transition-colors"
												>
													<IconGripVertical class="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground cursor-grab flex-shrink-0" />
													<div class={`w-2 h-2 rounded-full flex-shrink-0 ${colorEntry().dot}`} />
													<input
														class="flex-1 bg-transparent text-[13px] text-foreground outline-none min-w-0 placeholder:text-muted-foreground"
														value={col.label}
														onInput={(e) => updateColumn(idx(), "label", e.currentTarget.value)}
														placeholder="Column name"
													/>
													<select
														value={col.color}
														onChange={(e) => updateColumn(idx(), "color", e.currentTarget.value)}
														class="text-[12px] bg-background border border-border rounded px-2 py-1 text-foreground outline-none flex-shrink-0 cursor-pointer hover:border-ring/50 transition-colors"
													>
														<For each={COLOR_OPTIONS}>
															{(opt) => <option value={opt.value}>{opt.label}</option>}
														</For>
													</select>
													<div class="flex items-center gap-1.5 flex-shrink-0">
														<span class="text-[11px] text-muted-foreground whitespace-nowrap">Done</span>
														<Toggle checked={col.isDone} onChange={(v) => updateColumn(idx(), "isDone", v)} />
													</div>
													<button
														type="button"
														onClick={() => setKanbanColumns(p => p.filter((_, i) => i !== idx()))}
														class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
													>
														<IconTrash class="h-3.5 w-3.5" />
													</button>
												</div>
											);
										}}
									</For>
								</div>
								<div class="flex gap-2 items-center">
									<input
										class="input flex-1 text-[13px]"
										placeholder="New column name..."
										value={newColumnLabel()}
										onInput={(e) => setNewColumnLabel(e.currentTarget.value)}
										onKeyDown={(e) => e.key === "Enter" && addColumn()}
									/>
									<select
										value={newColumnColor()}
										onChange={(e) => setNewColumnColor(e.currentTarget.value)}
										class="text-[12px] bg-background border border-border rounded px-2 py-1.5 text-foreground outline-none flex-shrink-0 cursor-pointer hover:border-ring/50 transition-colors"
									>
										<For each={COLOR_OPTIONS}>
											{(opt) => <option value={opt.value}>{opt.label}</option>}
										</For>
									</select>
									<div class="flex items-center gap-1.5 flex-shrink-0 text-[12px] text-muted-foreground">
										<span>Done</span>
										<Toggle checked={newColumnIsDone()} onChange={setNewColumnIsDone} />
									</div>
									<Button size="sm" variant="outline" onClick={addColumn} class="gap-1.5 flex-shrink-0">
										<IconPlus class="h-3.5 w-3.5" />
										Add
									</Button>
								</div>
								<Show when={newColumnLabel()}>
									<p class="text-[11px] text-muted-foreground mt-1.5">
										Internal key: <code class="font-mono">{toSlug(newColumnLabel())}</code>
									</p>
								</Show>
							</Show>

							{/* EMAIL */}
							<Show when={tab() === "email"}>
								<SectionHeader
									title="Email (SMTP)"
									description="Configure outgoing email for status change notifications and team invitations. Uses direct SMTP — no third-party service required."
								/>
								<div class="flex flex-col gap-5">
									<div class="flex items-center justify-between p-4 rounded-lg border border-border bg-card">
										<div>
											<p class="text-[13px] font-semibold text-foreground">Enable email notifications</p>
											<p class="text-[12px] text-muted-foreground mt-0.5">Send emails when requests are updated and on new invitations.</p>
										</div>
										<Toggle checked={emailEnabled()} onChange={setEmailEnabled} />
									</div>

									<div class="grid grid-cols-2 gap-4">
										<FieldGroup label="SMTP Host">
											<input
												class="input text-[13px]"
												placeholder="smtp.gmail.com"
												value={emailHost()}
												onInput={(e) => setEmailHost(e.currentTarget.value)}
											/>
										</FieldGroup>
										<FieldGroup label="Port">
											<input
												class="input text-[13px]"
												type="number"
												placeholder="587"
												value={emailPort()}
												onInput={(e) => setEmailPort(e.currentTarget.value)}
											/>
										</FieldGroup>
									</div>

									<div class="flex items-center justify-between p-3 rounded-lg border border-border bg-secondary/30">
										<div>
											<p class="text-[13px] font-medium text-foreground">Use SMTPS (port 465)</p>
											<p class="text-[12px] text-muted-foreground">Off = STARTTLS (port 587). Turn on for legacy SMTPS.</p>
										</div>
										<Toggle checked={emailSecure()} onChange={setEmailSecure} />
									</div>

									<div class="grid grid-cols-2 gap-4">
										<FieldGroup label="Username">
											<input
												class="input text-[13px]"
												placeholder="you@gmail.com"
												value={emailUser()}
												onInput={(e) => setEmailUser(e.currentTarget.value)}
											/>
										</FieldGroup>
										<FieldGroup label="Password / App Password">
											<input
												class="input text-[13px]"
												type="password"
												placeholder="••••••••••••"
												value={emailPass()}
												onInput={(e) => setEmailPass(e.currentTarget.value)}
											/>
										</FieldGroup>
									</div>

									<div class="grid grid-cols-2 gap-4">
										<FieldGroup label="From Email" hint="The address emails are sent from.">
											<input
												class="input text-[13px]"
												placeholder="noreply@yourdomain.com"
												value={emailFromEmail()}
												onInput={(e) => setEmailFromEmail(e.currentTarget.value)}
											/>
										</FieldGroup>
										<FieldGroup label="From Name">
											<input
												class="input text-[13px]"
												placeholder="TIMMYG Studios"
												value={emailFromName()}
												onInput={(e) => setEmailFromName(e.currentTarget.value)}
											/>
										</FieldGroup>
									</div>

									<div class="rounded-lg border border-border bg-secondary/30 p-3 text-[12px] text-muted-foreground">
										<p class="font-medium text-foreground mb-1">Gmail tip</p>
										<p>Use an App Password (not your account password). Enable 2FA, then go to Google Account → Security → App Passwords.</p>
									</div>
								</div>
							</Show>

							{/* DISCORD */}
							<Show when={tab() === "discord"}>
								<SectionHeader
									title="Discord Webhook"
									description="Post events to a Discord channel using an incoming webhook. Create one in your server's channel settings under Integrations."
								/>
								<div class="flex flex-col gap-5">
									<div class="flex items-center justify-between p-4 rounded-lg border border-border bg-card">
										<div>
											<p class="text-[13px] font-semibold text-foreground">Enable Discord notifications</p>
											<p class="text-[12px] text-muted-foreground mt-0.5">Post events to a Discord channel in real time.</p>
										</div>
										<Toggle checked={discordEnabled()} onChange={setDiscordEnabled} />
									</div>

									<FieldGroup label="Webhook URL" hint="Paste the full Discord webhook URL here.">
										<input
											class="input text-[13px] font-mono"
											type="url"
											placeholder="https://discord.com/api/webhooks/..."
											value={discordWebhookUrl()}
											onInput={(e) => setDiscordWebhookUrl(e.currentTarget.value)}
										/>
									</FieldGroup>

									<div class="flex flex-col gap-2">
										<p class="text-[13px] font-semibold text-foreground">Events to send</p>
										{[
											{ label: "New request submitted", desc: "Notifies when a user submits a new feature, bug, or idea.", get: discordNewRequest, set: setDiscordNewRequest },
											{ label: "Request status changed", desc: "Notifies when an admin updates the status of a request.", get: discordStatusChange, set: setDiscordStatusChange },
											{ label: "New comment posted", desc: "Notifies when a user leaves a public comment on a request.", get: discordNewComment, set: setDiscordNewComment },
										].map((item) => (
											<div class="flex items-center justify-between p-3 rounded-lg border border-border bg-card">
												<div>
													<p class="text-[13px] font-medium text-foreground">{item.label}</p>
													<p class="text-[12px] text-muted-foreground">{item.desc}</p>
												</div>
												<Toggle checked={item.get()} onChange={item.set} />
											</div>
										))}
									</div>
								</div>
							</Show>

							{/* GITEA */}
							<Show when={tab() === "gitea"}>
								<SectionHeader
									title="Gitea Integration"
									description="Automatically create and sync Gitea issues when requests are accepted. Inbound webhooks keep Traverse updated when issues change in Gitea."
								/>
								<div class="flex flex-col gap-5">
									<div class="flex items-center justify-between p-4 rounded-lg border border-border bg-card">
										<div>
											<p class="text-[13px] font-semibold text-foreground">Enable Gitea integration</p>
											<p class="text-[12px] text-muted-foreground mt-0.5">Sync accepted requests to Gitea issues.</p>
										</div>
										<Toggle checked={giteaEnabled()} onChange={setGiteaEnabled} />
									</div>

									<div class="grid grid-cols-2 gap-4">
										<FieldGroup label="Gitea Base URL" hint="e.g. https://gitea.example.com">
											<input
												class="input text-[13px]"
												placeholder="https://gitea.example.com"
												value={giteaBaseUrl()}
												onInput={(e) => setGiteaBaseUrl(e.currentTarget.value)}
											/>
										</FieldGroup>
										<FieldGroup label="Access Token" hint="Leave blank to keep existing.">
											<input
												class="input text-[13px]"
												type="password"
												placeholder="••••••••••••"
												value={giteaToken()}
												onInput={(e) => setGiteaToken(e.currentTarget.value)}
											/>
										</FieldGroup>
									</div>

									<div class="grid grid-cols-2 gap-4">
										<FieldGroup label="Owner" hint="Gitea user or organization.">
											<input
												class="input text-[13px]"
												placeholder="my-org"
												value={giteaOwner()}
												onInput={(e) => setGiteaOwner(e.currentTarget.value)}
											/>
										</FieldGroup>
										<FieldGroup label="Repository">
											<input
												class="input text-[13px]"
												placeholder="my-repo"
												value={giteaRepo()}
												onInput={(e) => setGiteaRepo(e.currentTarget.value)}
											/>
										</FieldGroup>
									</div>

									<div class="flex flex-col gap-2">
										<p class="text-[13px] font-semibold text-foreground">Behavior</p>
										{[
											{ label: "Auto-create issue when accepted", desc: "Creates a Gitea issue when a request status is set to Accepted.", get: giteaAutoCreate, set: setGiteaAutoCreate },
											{ label: "Sync labels to Gitea", desc: "Mirror Traverse labels to Gitea issue labels on change.", get: giteaSyncLabels, set: setGiteaSyncLabels },
											{ label: "Close issue when denied", desc: "Closes the linked Gitea issue when a request is Denied or Already Exists.", get: giteaCloseOnDenied, set: setGiteaCloseOnDenied },
											{ label: "Reopen issue when reopened", desc: "Reopens the Gitea issue when a request moves back to Open or Accepted.", get: giteaReopenOnReopen, set: setGiteaReopenOnReopen },
										].map((item) => (
											<div class="flex items-center justify-between p-3 rounded-lg border border-border bg-card">
												<div>
													<p class="text-[13px] font-medium text-foreground">{item.label}</p>
													<p class="text-[12px] text-muted-foreground">{item.desc}</p>
												</div>
												<Toggle checked={item.get()} onChange={item.set} />
											</div>
										))}
									</div>

									<div class="flex flex-col gap-3 p-4 rounded-lg border border-border bg-card">
										<div>
											<p class="text-[13px] font-semibold text-foreground">Inbound Webhook</p>
											<p class="text-[12px] text-muted-foreground mt-0.5">Register a webhook in your Gitea repo so Traverse receives issue updates. Save settings first, then click Register.</p>
										</div>
										<FieldGroup label="Webhook Secret" hint="Leave blank to keep existing.">
											<input
												class="input text-[13px]"
												type="password"
												placeholder="••••••••••••"
												value={giteaWebhookSecret()}
												onInput={(e) => setGiteaWebhookSecret(e.currentTarget.value)}
											/>
										</FieldGroup>
										<Show
											when={giteaWebhookId()}
											fallback={
												<Button
													size="sm"
													variant="outline"
													onClick={handleRegisterWebhook}
													loading={giteaWebhookLoading()}
													class="self-start gap-1.5"
												>
													<IconGitBranch class="h-3.5 w-3.5" />
													Register Webhook
												</Button>
											}
										>
											{(hookId) => (
												<div class="flex items-center justify-between gap-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
													<p class="text-[12px] text-foreground flex items-center gap-1.5">
														<IconGitBranch class="h-3 w-3 text-primary flex-shrink-0" />
														Webhook registered
														<code class="font-mono text-[11px] bg-secondary border border-border rounded px-1.5 py-0.5">#{hookId()}</code>
													</p>
													<Button
														size="sm"
														variant="outline"
														onClick={handleUnregisterWebhook}
														loading={giteaWebhookLoading()}
														class="text-destructive hover:text-destructive border-destructive/30 hover:border-destructive/50 flex-shrink-0"
													>
														Unregister
													</Button>
												</div>
											)}
										</Show>
									</div>

									<div class="rounded-lg border border-border bg-secondary/30 p-3 text-[12px] text-muted-foreground">
										<p class="font-medium text-foreground mb-1">Webhook URL</p>
										<code class="text-[11px] font-mono break-all">{typeof window !== "undefined" ? window.location.origin : ""}/api/webhooks/gitea</code>
										<p class="mt-2">Point your Gitea repository webhook at this URL with the secret above.</p>
									</div>

									<div class="rounded-lg border border-border bg-secondary/30 p-3 text-[12px] text-muted-foreground flex items-start gap-2">
										<IconExternalLink class="h-3.5 w-3.5 text-muted-foreground flex-shrink-0 mt-0.5" />
										<p>To create a token in Gitea: <strong class="text-foreground">Settings → Applications → Generate Token</strong>. The token needs <strong class="text-foreground">issues</strong> read/write and <strong class="text-foreground">repository</strong> read access.</p>
									</div>
								</div>
							</Show>

							{/* MEMBERS */}
							<Show when={tab() === "members"}>
								<SectionHeader
									title="Team Members"
									description="Manage who has access to your workspace and their roles. Admins can manage requests and settings."
								/>

								{/* Invite form */}
								<div class="rounded-lg border border-border bg-card p-4 mb-6">
									<p class="text-[13px] font-semibold text-foreground mb-3">Invite someone</p>
									<div class="flex gap-2">
										<input
											class="input flex-1 text-[13px]"
											type="email"
											placeholder="colleague@example.com"
											value={inviteEmail()}
											onInput={(e) => setInviteEmail(e.currentTarget.value)}
											onKeyDown={(e) => e.key === "Enter" && handleSendInvite()}
										/>
										<select
											class="text-[12px] bg-background border border-border rounded px-2 py-1 text-foreground outline-none flex-shrink-0 cursor-pointer"
											value={inviteRole()}
											onChange={(e) => setInviteRole(e.currentTarget.value)}
										>
											<option value="member">Member</option>
											<option value="admin">Admin</option>
										</select>
										<Button size="sm" onClick={handleSendInvite} loading={inviting()} class="flex-shrink-0">
											Send Invite
										</Button>
									</div>
									<Show when={inviteResult()}>
										{(r) => (
											<div class="mt-3 p-3 rounded-md bg-primary/5 border border-primary/20">
												<div class="flex items-center justify-between gap-2 mb-1">
													<p class="text-[12px] text-muted-foreground">
														{r().emailSent ? "Invitation sent by email. Share this link as a backup:" : "Email not configured. Share this invite link:"}
													</p>
													<button
														type="button"
														onClick={() => copyInviteUrl(r().inviteUrl)}
														class="flex items-center gap-1 text-[11px] text-primary hover:text-primary/80 transition-colors flex-shrink-0"
													>
														<Show when={copiedInvite()} fallback={<IconCopy class="h-3 w-3" />}>
															<IconCheck class="h-3 w-3" />
														</Show>
														{copiedInvite() ? "Copied!" : "Copy"}
													</button>
												</div>
												<code class="text-[11px] font-mono text-foreground break-all block">{r().inviteUrl}</code>
											</div>
										)}
									</Show>
								</div>

								{/* Pending invitations */}
								<Show when={(invitations() ?? []).filter(i => i.status === "pending").length > 0}>
									<p class="text-[13px] font-semibold text-foreground mb-2">Pending Invitations</p>
									<div class="flex flex-col gap-1 mb-6">
										<For each={(invitations() ?? []).filter(i => i.status === "pending")}>
											{(inv) => (
												<div class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-border bg-card">
													<div class="flex-1 min-w-0">
														<p class="text-[13px] text-foreground font-medium">{inv.email}</p>
														<p class="text-[11px] text-muted-foreground capitalize">
															{inv.role} · Expires {new Date(inv.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
														</p>
													</div>
													<button
														type="button"
														onClick={() => handleCancelInvite(inv.id)}
														class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
														title="Cancel invitation"
													>
														<IconX class="h-3.5 w-3.5" />
													</button>
												</div>
											)}
										</For>
									</div>
								</Show>

								{/* Members list */}
								<p class="text-[13px] font-semibold text-foreground mb-2">Members</p>
								<Show when={members.loading}>
									<div class="flex flex-col gap-1">
										<For each={[1, 2, 3]}>
											{() => <div class="h-14 rounded-lg bg-card animate-pulse border border-border" />}
										</For>
									</div>
								</Show>
								<Show when={!members.loading && (members() ?? []).length === 0}>
									<p class="text-[13px] text-muted-foreground py-4">No members yet. Invite someone above.</p>
								</Show>
								<div class="flex flex-col gap-1">
									<For each={members() ?? []}>
										{(member) => (
											<div class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-border bg-card">
												<Show
													when={member.image}
													fallback={
														<div class="w-8 h-8 rounded-full bg-secondary border border-border flex-shrink-0 flex items-center justify-center text-[12px] font-bold text-muted-foreground">
															{(member.name ?? "?").charAt(0).toUpperCase()}
														</div>
													}
												>
													<img src={member.image!} alt="" class="w-8 h-8 rounded-full object-cover flex-shrink-0" />
												</Show>
												<div class="flex-1 min-w-0">
													<p class="text-[13px] text-foreground font-medium">{member.name}</p>
													<p class="text-[11px] text-muted-foreground truncate">{member.email}</p>
												</div>
												<select
													class="text-[12px] bg-background border border-border rounded px-2 py-1 text-foreground outline-none flex-shrink-0 cursor-pointer"
													value={member.role}
													onChange={(e) => handleUpdateRole(member.id, e.currentTarget.value as OrgMember["role"])}
												>
													<option value="member">Member</option>
													<option value="admin">Admin</option>
													<option value="owner">Owner</option>
												</select>
												<button
													type="button"
													onClick={() => handleRemoveMember(member.id)}
													class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors"
													title="Remove member"
												>
													<IconTrash class="h-3.5 w-3.5" />
												</button>
											</div>
										)}
									</For>
								</div>
							</Show>

							{/* LABELS */}
							<Show when={tab() === "labels"}>
								<SectionHeader
									title="Labels"
									description="Create labels to tag and categorize requests. Admins can apply labels from the request detail page."
								/>

								<Show when={allLabels.loading}>
									<div class="flex flex-col gap-1 mb-4">
										<For each={[1, 2, 3]}>
											{() => <div class="h-10 rounded-lg bg-card animate-pulse border border-border" />}
										</For>
									</div>
								</Show>

								<Show when={(allLabels() ?? []).length > 0}>
									<div class="flex flex-col gap-1 mb-4">
										<For each={allLabels() ?? []}>
											{(label) => (
												<Show
													when={editingLabelId() === label.id}
													fallback={
														<div class="flex items-center gap-3 px-3 py-2 rounded-lg border border-border bg-card group">
															<div
																class="w-3 h-3 rounded-full flex-shrink-0 border border-black/10"
																style={{ "background-color": label.color }}
															/>
															<span class="flex-1 text-[13px] text-foreground">{label.name}</span>
															<code class="text-[11px] font-mono text-muted-foreground">{label.color}</code>
															<button
																type="button"
																onClick={() => startEditLabel(label)}
																class="opacity-0 group-hover:opacity-100 text-[11px] text-muted-foreground hover:text-foreground transition-all"
															>
																Edit
															</button>
															<button
																type="button"
																onClick={() => handleDeleteLabel(label.id)}
																class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-colors opacity-0 group-hover:opacity-100"
															>
																<IconTrash class="h-3.5 w-3.5" />
															</button>
														</div>
													}
												>
													<div class="flex items-center gap-2 px-3 py-2 rounded-lg border border-primary/40 bg-card">
														<input
															type="color"
															value={editingLabelColor()}
															onInput={(e) => setEditingLabelColor(e.currentTarget.value)}
															class="h-7 w-10 rounded cursor-pointer border border-border bg-background p-0.5 flex-shrink-0"
														/>
														<input
															class="flex-1 bg-transparent text-[13px] text-foreground outline-none min-w-0"
															value={editingLabelName()}
															onInput={(e) => setEditingLabelName(e.currentTarget.value)}
															onKeyDown={(e) => {
																if (e.key === "Enter") handleSaveLabel(label.id);
																if (e.key === "Escape") setEditingLabelId(null);
															}}
														/>
														<Button size="sm" onClick={() => handleSaveLabel(label.id)} class="flex-shrink-0">Save</Button>
														<button
															type="button"
															onClick={() => setEditingLabelId(null)}
															class="flex-shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground transition-colors"
														>
															<IconX class="h-3.5 w-3.5" />
														</button>
													</div>
												</Show>
											)}
										</For>
									</div>
								</Show>

								{/* Add label row */}
								<div class="flex gap-2 items-center">
									<input
										type="color"
										value={newLabelColor()}
										onInput={(e) => setNewLabelColor(e.currentTarget.value)}
										class="h-9 w-12 rounded-md cursor-pointer border border-border bg-background p-0.5 flex-shrink-0"
									/>
									<input
										class="input flex-1 text-[13px]"
										placeholder="Label name..."
										value={newLabelName()}
										onInput={(e) => setNewLabelName(e.currentTarget.value)}
										onKeyDown={(e) => e.key === "Enter" && handleAddLabel()}
									/>
									<Button size="sm" variant="outline" onClick={handleAddLabel} loading={labelSaving()} class="gap-1.5 flex-shrink-0">
										<IconPlus class="h-3.5 w-3.5" />
										Add Label
									</Button>
								</div>
							</Show>

						</div>
					</div>

					{/* ── Save bar (hidden on members/labels tabs) ── */}
					<Show when={HAS_SAVE_BAR.includes(tab())}>
						<div class="flex items-center justify-end gap-3 px-8 py-4 border-t border-border flex-shrink-0 bg-background">
							<Show when={saveStatus() === "saved"}>
								<span class="flex items-center gap-1.5 text-[13px] text-success">
									<IconCheck class="h-3.5 w-3.5" />
									Changes saved
								</span>
							</Show>
							<Show when={saveStatus() === "error"}>
								<span class="text-[13px] text-destructive">Failed to save — try again</span>
							</Show>
							<Button onClick={save} loading={saving()}>
								Save Changes
							</Button>
						</div>
					</Show>
				</div>
			</div>
		</Show>
	);
}
