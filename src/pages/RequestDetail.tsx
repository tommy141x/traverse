import { A, useNavigate, useParams } from "@solidjs/router";
import { createEffect, createMemo, createResource, createSignal, For, Show } from "solid-js";
import { Button } from "@/components";
import { TypeBadge, StatusBadge, ProductBadge } from "@/components/RequestCard";
import {
	adminDeleteComment,
	adminDeleteRequest,
	adminUpdateRequest,
	adminSetRequestLabels,
	adminGiteaSync,
	castVote,
	fetchRequest,
	fetchRequestActivity,
	fetchMembers,
	fetchAdminLabels,
	postComment,
	removeVote,
	type ActivityEntry,
	type Comment,
	type KanbanStatus,
	type Label,
	type OrgMember,
	type Priority,
	type RequestProduct,
	type RequestStatus,
	type RequestType,
} from "@/lib/api";
import { useSettingsContext } from "@/lib/settings";
import { formatTimeAgo, makeReqId } from "@/lib/utils";
import { useSession } from "@/lib/auth-client";
import IconChevronLeft from "~icons/lucide/chevron-left";
import IconArrowUp from "~icons/lucide/arrow-up";
import IconArrowDown from "~icons/lucide/arrow-down";
import IconMessageSquare from "~icons/lucide/message-square";
import IconShield from "~icons/lucide/shield";
import IconTrash from "~icons/lucide/trash-2";
import IconLock from "~icons/lucide/lock";
import IconActivity from "~icons/lucide/activity";
import IconUser from "~icons/lucide/user";
import IconTag from "~icons/lucide/tag";
import IconPlus from "~icons/lucide/plus";
import IconX from "~icons/lucide/x";
import IconGitBranch from "~icons/lucide/git-branch";
import IconExternalLink from "~icons/lucide/external-link";
import IconRefreshCw from "~icons/lucide/refresh-cw";

const TYPE_OPTIONS: { value: RequestType; label: string }[] = [
	{ value: "feature", label: "Feature" },
	{ value: "bug",     label: "Bug" },
	{ value: "idea",    label: "Idea" },
];

const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
	{ value: "low",    label: "Low" },
	{ value: "medium", label: "Medium" },
	{ value: "high",   label: "High" },
];

function activityLabel(entry: ActivityEntry): string {
	const m = entry.metadata ?? {};
	switch (entry.type) {
		case "created":              return "submitted this request";
		case "status_change":        return `changed status from ${m.from} to ${m.to}`;
		case "kanban_change":        return `moved to "${m.to}"`;
		case "priority_change":      return `set priority to ${m.to}`;
		case "type_change":          return `changed type from ${m.from} to ${m.to}`;
		case "product_change":       return `changed product to ${m.to}`;
		case "assigned":             return `assigned this request`;
		case "unassigned":           return "removed the assignee";
		case "label_added":          return `added label "${m.labelName}"`;
		case "label_removed":        return `removed label "${m.labelName}"`;
		case "comment_added":        return "added a comment";
		case "internal_comment_added": return "added an internal note";
		case "gitea_issue_created":  return `created Gitea issue #${m.issueNumber}`;
		case "gitea_issue_updated":  return "synced request to Gitea";
		case "gitea_issue_closed":   return `closed Gitea issue #${m.issueNumber}`;
		case "gitea_issue_reopened": return `reopened Gitea issue #${m.issueNumber}`;
		case "gitea_labels_synced":  return `synced labels to Gitea issue #${m.issueNumber}`;
		case "gitea_webhook_received": return "received Gitea webhook event";
		default:                     return entry.type.replace(/_/g, " ");
	}
}

export default function RequestDetail() {
	const params = useParams<{ id: string }>();
	const navigate = useNavigate();
	const session = useSession();
	const isAuthed = () => !!session()?.data?.user;
	const { settings } = useSettingsContext();
	const isAdmin = () => (session()?.data?.user as { role?: string } | undefined)?.role === "admin";
	const isLocked = () => req()?.status === "accepted" && !isAdmin();

	const requestId = () => {
		const n = Number(params.id);
		return Number.isInteger(n) && n > 0 ? n : null;
	};

	const [data, { refetch }] = createResource(requestId, (id) => fetchRequest(id));
	const [activityLog] = createResource(requestId, (id) => fetchRequestActivity(id));

	// Admin-only resources
	const [members] = createResource(isAdmin, (admin) => admin ? fetchMembers() : null);
	const [allLabels, { refetch: refetchLabels }] = createResource(isAdmin, (admin) => admin ? fetchAdminLabels() : null);

	const req = () => data()?.request ?? null;

	// Vote state
	const [voteCount, setVoteCount] = createSignal(0);
	const [userVote, setUserVote] = createSignal<number | null>(null);
	const [voteError, setVoteError] = createSignal<string | null>(null);
	createEffect(() => {
		const r = req();
		if (r) {
			setVoteCount(r.voteCount);
			setUserVote(r.userVote ?? null);
		}
	});

	async function handleVote(value: 1 | -1) {
		if (!isAuthed() || !requestId()) return;
		setVoteError(null);
		const prev = userVote();
		if (prev === value) {
			setUserVote(null);
			setVoteCount((n) => n - value);
			await removeVote(requestId()!).catch(() => {
				setUserVote(prev);
				setVoteCount((n) => n + value);
				setVoteError("Failed to remove vote");
			});
		} else {
			setUserVote(value);
			setVoteCount((n) => n - (prev ?? 0) + value);
			await castVote(requestId()!, value).catch(() => {
				setUserVote(prev);
				setVoteCount((n) => n + (prev ?? 0) - value);
				setVoteError("Failed to cast vote");
			});
		}
	}

	// Admin field state
	const [adminStatus, setAdminStatus] = createSignal<RequestStatus>("open");
	const [adminType, setAdminType] = createSignal<RequestType>("feature");
	const [adminProduct, setAdminProduct] = createSignal<RequestProduct>("");
	const [adminKanban, setAdminKanban] = createSignal<KanbanStatus>("backlog");
	const [adminPriority, setAdminPriority] = createSignal<Priority | "">("");
	const [adminAssignee, setAdminAssignee] = createSignal<string>("");
	const [adminLabelIds, setAdminLabelIds] = createSignal<Set<number>>(new Set());
	const [showLabelPicker, setShowLabelPicker] = createSignal(false);
	const [adminSaving, setAdminSaving] = createSignal(false);
	const [giteaLoading, setGiteaLoading] = createSignal(false);
	const [giteaError, setGiteaError] = createSignal<string | null>(null);

	createEffect(() => {
		const r = req();
		if (r) {
			setAdminStatus(r.status);
			setAdminType(r.type);
			setAdminProduct(r.product);
			setAdminKanban(r.kanbanStatus ?? "backlog");
			setAdminPriority(r.priority ?? "");
			setAdminAssignee(r.assigneeId ?? "");
			setAdminLabelIds(new Set((r.labels ?? []).map(l => l.id)));
		}
	});

	async function handleAdminUpdate(patch: Parameters<typeof adminUpdateRequest>[1]) {
		const id = requestId();
		if (!id) return;
		setAdminSaving(true);
		try {
			await adminUpdateRequest(id, patch);
			refetch();
		} finally {
			setAdminSaving(false);
		}
	}

	async function handleAssigneeChange(assigneeId: string) {
		setAdminAssignee(assigneeId);
		await handleAdminUpdate({ assigneeId: assigneeId || null });
	}

	async function handleToggleLabel(labelId: number) {
		const id = requestId();
		if (!id) return;
		const current = new Set(adminLabelIds());
		if (current.has(labelId)) {
			current.delete(labelId);
		} else {
			current.add(labelId);
		}
		setAdminLabelIds(current);
		await adminSetRequestLabels(id, [...current]);
		refetchLabels();
	}

	async function handleGiteaAction(action: "push" | "sync-labels" | "close" | "reopen" | "unlink") {
		const id = requestId();
		if (!id) return;
		setGiteaLoading(true);
		setGiteaError(null);
		try {
			await adminGiteaSync(id, action);
			refetch();
		} catch (err) {
			setGiteaError((err as Error).message ?? "Gitea action failed");
		} finally {
			setGiteaLoading(false);
		}
	}

	async function handleDeleteRequest() {
		const id = requestId();
		if (!id || !confirm("Permanently delete this request? This cannot be undone.")) return;
		await adminDeleteRequest(id);
		navigate("/");
	}

	// Comments
	const [deletedCommentIds, setDeletedCommentIds] = createSignal<Set<number>>(new Set());
	const [localComments, setLocalComments] = createSignal<Comment[]>([]);
	const allComments = createMemo(() => {
		const base = data()?.comments ?? [];
		const local = localComments();
		const deleted = deletedCommentIds();
		const baseIds = new Set(base.map((b) => b.id));
		const merged = local.length
			? [...base, ...local.filter((c) => !baseIds.has(c.id))]
			: base;
		return merged.filter((c) => !deleted.has(c.id));
	});

	async function handleDeleteComment(id: number) {
		if (!confirm("Delete this comment?")) return;
		await adminDeleteComment(id);
		setDeletedCommentIds((s) => new Set([...s, id]));
	}

	const [commentText, setCommentText] = createSignal("");
	const [isInternalComment, setIsInternalComment] = createSignal(false);
	const [submittingComment, setSubmittingComment] = createSignal(false);
	const [commentError, setCommentError] = createSignal<string | null>(null);

	async function handleComment(e: Event) {
		e.preventDefault();
		const text = commentText().trim();
		const id = requestId();
		if (!text || !id) return;
		setCommentError(null);
		setSubmittingComment(true);
		try {
			const created = await postComment(id, text, isAdmin() ? isInternalComment() : false);
			setLocalComments((prev) => [...prev, created]);
			setCommentText("");
			setIsInternalComment(false);
		} catch {
			setCommentError("Failed to post comment — please try again");
		} finally {
			setSubmittingComment(false);
		}
	}

	const currentLabelObjs = () => {
		const ids = adminLabelIds();
		return (allLabels() ?? []).filter(l => ids.has(l.id));
	};

	const availableLabels = () => {
		const ids = adminLabelIds();
		return (allLabels() ?? []).filter(l => !ids.has(l.id));
	};

	return (
		<div class="flex-1 overflow-auto">
			<div class="max-w-4xl mx-auto px-6 py-6">
				<A
					href="/"
					class="inline-flex items-center gap-1 text-[11px] font-bold tracking-widest text-muted-foreground hover:text-foreground transition-colors mb-6 no-underline uppercase"
				>
					<IconChevronLeft class="h-3 w-3" />
					All Feedback
				</A>

				<Show when={data.loading}>
					<div class="flex flex-col gap-4">
						<div class="h-8 w-64 rounded-lg bg-card animate-pulse" />
						<div class="h-5 w-40 rounded-lg bg-card animate-pulse" />
						<div class="h-3 w-full rounded-lg bg-card animate-pulse" />
						<div class="h-24 w-full rounded-lg bg-card animate-pulse" />
					</div>
				</Show>

				<Show when={data.error}>
					<div class="text-sm text-destructive py-8 text-center">Failed to load request.</div>
				</Show>

				<Show when={req()}>
					{(request) => (
						<div class="flex gap-6 items-start">
							{/* ── Main content ── */}
							<div class="flex-1 min-w-0">
								{/* Badges */}
								<div class="flex items-center gap-1.5 flex-wrap mb-3">
									<TypeBadge type={request().type} />
									<StatusBadge status={request().status} />
									<ProductBadge product={request().product} />
									<span class="text-[10px] font-mono text-muted-foreground">{makeReqId(request().id)}</span>
								</div>

								{/* Labels (visible to all) */}
								<Show when={(request().labels ?? []).length > 0}>
									<div class="flex items-center gap-1.5 flex-wrap mb-3">
										<For each={request().labels ?? []}>
											{(label) => (
												<span
													class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
													style={{ "background-color": label.color + "22", color: label.color }}
												>
													<span
														class="w-1.5 h-1.5 rounded-full flex-shrink-0"
														style={{ "background-color": label.color }}
													/>
													{label.name}
												</span>
											)}
										</For>
									</div>
								</Show>

								{/* Title */}
								<h1 class="text-[24px] font-bold text-foreground leading-tight mb-3">
									{request().title}
								</h1>

								{/* Author row */}
								<div class="flex items-center gap-3 text-[13px] text-muted-foreground mb-5 pb-5 border-b border-border flex-wrap">
									<div class="flex items-center gap-1.5">
										<Show when={request().authorImage}>
											<img src={request().authorImage!} alt="" class="w-5 h-5 rounded-full object-cover" />
										</Show>
										<span class="font-medium text-foreground">{request().authorName}</span>
									</div>
									<span>{formatTimeAgo(request().submittedAt)}</span>
									<span class="flex items-center gap-1">
										<IconArrowUp class="h-3.5 w-3.5" />
										{voteCount()} vote{voteCount() === 1 ? "" : "s"}
									</span>
									<span class="flex items-center gap-1">
										<IconMessageSquare class="h-3.5 w-3.5" />
										{allComments().filter(c => !c.isInternal).length} comment{allComments().filter(c => !c.isInternal).length === 1 ? "" : "s"}
									</span>
								</div>

								{/* Description */}
								<div class="rounded-lg border border-border bg-card p-5 mb-6">
									<p class="text-[14px] text-foreground leading-relaxed whitespace-pre-wrap">
										{request().description}
									</p>
								</div>

								{/* Comments */}
								<div class="flex items-center gap-2 mb-4">
									<IconMessageSquare class="h-4 w-4 text-muted-foreground" />
									<span class="text-[14px] font-semibold text-foreground">
										{allComments().filter(c => !c.isInternal).length} Comment{allComments().filter(c => !c.isInternal).length === 1 ? "" : "s"}
										<Show when={isAdmin() && allComments().filter(c => c.isInternal).length > 0}>
											<span class="ml-2 text-[12px] font-normal text-amber-500">
												+{allComments().filter(c => c.isInternal).length} internal
											</span>
										</Show>
									</span>
								</div>

								<Show when={allComments().length > 0}>
									<div class="border-t border-border mb-5">
										<For each={allComments()}>
											{(comment) => (
												<div class={`flex gap-3 py-4 border-b border-border last:border-b-0 group ${comment.isInternal ? "bg-amber-500/5 -mx-2 px-2 rounded" : ""}`}>
													<Show
														when={comment.authorImage}
														fallback={
															<div class="w-7 h-7 rounded-full bg-secondary border border-border flex-shrink-0 flex items-center justify-center text-[11px] font-bold text-muted-foreground">
																{comment.authorName.charAt(0).toUpperCase()}
															</div>
														}
													>
														<img src={comment.authorImage!} alt="" class="w-7 h-7 rounded-full object-cover flex-shrink-0" />
													</Show>
													<div class="flex-1 min-w-0">
														<div class="flex items-center gap-2 mb-1">
															<span class="text-[13px] font-semibold text-foreground">{comment.authorName}</span>
															<span class="text-[12px] text-muted-foreground">{formatTimeAgo(comment.createdAt)}</span>
															<Show when={comment.isInternal}>
																<span class="flex items-center gap-1 text-[10px] font-bold tracking-wide text-amber-500 uppercase">
																	<IconLock class="h-2.5 w-2.5" />
																	Internal
																</span>
															</Show>
															<Show when={isAdmin()}>
																<button
																	type="button"
																	onClick={() => handleDeleteComment(comment.id)}
																	class="ml-auto opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all flex-shrink-0"
																	title="Delete comment"
																>
																	<IconTrash class="h-3.5 w-3.5" />
																</button>
															</Show>
														</div>
														<p class="text-[13px] text-foreground leading-relaxed whitespace-pre-wrap">{comment.body}</p>
													</div>
												</div>
											)}
										</For>
									</div>
								</Show>

								{/* Comment input */}
								<Show when={isLocked()}>
									<div class="flex items-center gap-2 py-4 px-4 rounded-lg border border-border bg-secondary/50 text-[13px] text-muted-foreground">
										<IconLock class="h-3.5 w-3.5 flex-shrink-0" />
										This request is on the roadmap — comments are locked.
									</div>
								</Show>
								<Show
									when={isAuthed() && !isLocked()}
									fallback={<Show when={!isLocked()}><p class="text-[13px] text-muted-foreground py-4">Sign in to leave a comment.</p></Show>}
								>
									<form onSubmit={handleComment} class="flex gap-3">
										<Show
											when={session()?.data?.user?.image}
											fallback={
												<div class="w-9 h-9 rounded-full bg-secondary border border-border flex-shrink-0 flex items-center justify-center text-[13px] font-bold text-muted-foreground">
													{(session()?.data?.user?.name ?? "?").charAt(0).toUpperCase()}
												</div>
											}
										>
											<img src={session()!.data!.user!.image!} alt="" class="w-9 h-9 rounded-full object-cover flex-shrink-0" />
										</Show>
										<div class="flex-1 flex flex-col gap-2">
											<textarea
												class="input resize-none min-h-[100px] text-[13px] pt-3"
												placeholder={isInternalComment() ? "Internal note (only visible to admins)..." : "Add a comment..."}
												value={commentText()}
												onInput={(e) => setCommentText(e.currentTarget.value)}
												maxLength={2000}
											/>
											<div class="flex items-center justify-between gap-2">
												<div class="flex items-center gap-2">
													<Show when={commentError()}>
														<p class="text-[12px] text-destructive">{commentError()}</p>
													</Show>
													<Show when={isAdmin()}>
														<label class="flex items-center gap-1.5 cursor-pointer select-none">
															<input
																type="checkbox"
																class="accent-amber-500"
																checked={isInternalComment()}
																onChange={(e) => setIsInternalComment(e.currentTarget.checked)}
															/>
															<span class="text-[12px] text-muted-foreground flex items-center gap-1">
																<IconLock class="h-3 w-3" />
																Internal note
															</span>
														</label>
													</Show>
												</div>
												<Button
													type="submit"
													size="sm"
													loading={submittingComment()}
													disabled={!commentText().trim()}
												>
													{isInternalComment() ? "Post Note" : "Post Comment"}
												</Button>
											</div>
										</div>
									</form>
								</Show>

								{/* Activity log */}
								<Show when={(activityLog() ?? []).length > 0}>
									<div class="mt-8 pt-6 border-t border-border">
										<div class="flex items-center gap-2 mb-4">
											<IconActivity class="h-4 w-4 text-muted-foreground" />
											<span class="text-[13px] font-semibold text-foreground">Activity</span>
										</div>
										<div class="flex flex-col gap-0">
											<For each={activityLog()}>
												{(entry) => (
													<div class="flex gap-3 py-2.5 border-b border-border/50 last:border-b-0">
														<Show
															when={entry.authorImage}
															fallback={
																<div class="w-6 h-6 rounded-full bg-secondary border border-border flex-shrink-0 flex items-center justify-center text-[10px] font-bold text-muted-foreground mt-0.5">
																	{entry.authorName.charAt(0).toUpperCase()}
																</div>
															}
														>
															<img src={entry.authorImage!} alt="" class="w-6 h-6 rounded-full object-cover flex-shrink-0 mt-0.5" />
														</Show>
														<div class="flex-1 min-w-0">
															<span class="text-[12px] text-foreground font-medium">{entry.authorName}</span>
															<span class="text-[12px] text-muted-foreground"> {activityLabel(entry)}</span>
															<span class="text-[11px] text-muted-foreground/60 ml-2">{formatTimeAgo(entry.createdAt)}</span>
														</div>
													</div>
												)}
											</For>
										</div>
									</div>
								</Show>
							</div>

							{/* ── Sidebar ── */}
							<div class="w-60 flex-shrink-0">
								{/* Vote panel */}
								<div class="rounded-lg border border-border bg-card overflow-hidden mb-4">
									<button
										type="button"
										onClick={() => handleVote(1)}
										disabled={!isAuthed()}
										class={`w-full flex items-center justify-center gap-2 py-3 text-[13px] font-semibold transition-colors ${
											userVote() === 1
												? "bg-primary text-primary-foreground"
												: "text-foreground hover:bg-primary/10 hover:text-primary"
										} disabled:opacity-40 disabled:cursor-not-allowed`}
									>
										<IconArrowUp class="h-4 w-4" />
										Upvote
									</button>

									<div class="py-4 flex flex-col items-center border-y border-border">
										<span class="text-[36px] font-bold text-foreground leading-none tabular-nums">
											{voteCount()}
										</span>
										<span class="text-[11px] font-bold tracking-widest text-muted-foreground uppercase mt-1">
											Votes
										</span>
									</div>

									<button
										type="button"
										onClick={() => handleVote(-1)}
										disabled={!isAuthed()}
										class={`w-full flex items-center justify-center gap-2 py-3 text-[13px] font-semibold transition-colors ${
											userVote() === -1
												? "bg-destructive/20 text-destructive"
												: "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
										} disabled:opacity-40 disabled:cursor-not-allowed`}
									>
										<IconArrowDown class="h-4 w-4" />
										Downvote
									</button>
								</div>

								<Show when={voteError()}>
									<p class="text-[11px] text-destructive text-center mb-3">{voteError()}</p>
								</Show>

								{/* Meta */}
								<div class="rounded-lg border border-border bg-card p-4 flex flex-col gap-3 text-[12px] mb-4">
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">Reference</span>
										<span class="font-mono text-[11px] bg-secondary border border-border rounded px-1.5 py-0.5 text-foreground">{makeReqId(request().id)}</span>
									</div>
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">Status</span>
										<StatusBadge status={request().status} />
									</div>
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">Product</span>
										<ProductBadge product={request().product} />
									</div>
									<Show when={request().assigneeName}>
										<div class="flex items-center justify-between gap-2">
											<span class="text-muted-foreground">Assignee</span>
											<div class="flex items-center gap-1.5">
												<Show when={request().assigneeImage}>
													<img src={request().assigneeImage!} alt="" class="w-4 h-4 rounded-full object-cover" />
												</Show>
												<span class="text-foreground truncate max-w-[100px]">{request().assigneeName}</span>
											</div>
										</div>
									</Show>
									<Show when={isAdmin() && request().giteaIssueUrl}>
										<div class="flex items-center justify-between gap-2">
											<span class="text-muted-foreground flex items-center gap-1">
												<IconGitBranch class="h-3 w-3" />
												Gitea
											</span>
											<a
												href={request().giteaIssueUrl!}
												target="_blank"
												rel="noopener noreferrer"
												class="flex items-center gap-1 text-primary hover:text-primary/80 transition-colors"
												onClick={(e) => e.stopPropagation()}
											>
												#{request().giteaIssueNumber}
												<IconExternalLink class="h-3 w-3" />
											</a>
										</div>
									</Show>
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">Reported</span>
										<span class="text-foreground">{formatTimeAgo(request().submittedAt)}</span>
									</div>
									<div class="flex items-center justify-between gap-2">
										<span class="text-muted-foreground">By</span>
										<div class="flex items-center gap-1.5">
											<Show when={request().authorImage}>
												<img src={request().authorImage!} alt="" class="w-4 h-4 rounded-full object-cover" />
											</Show>
											<span class="text-foreground truncate max-w-[100px]">{request().authorName}</span>
										</div>
									</div>
								</div>

								{/* Admin panel */}
								<Show when={isAdmin()}>
									<div class="rounded-lg border border-primary/20 bg-primary/5 p-4 flex flex-col gap-3">
										<div class="flex items-center gap-1.5 text-[11px] font-bold tracking-widest text-primary uppercase mb-1">
											<IconShield class="h-3.5 w-3.5" />
											Admin Controls
										</div>

										<div class="flex flex-col gap-1">
											<label class="text-[11px] text-muted-foreground font-medium">Status</label>
											<select
												class="input text-[12px] h-8 px-2"
												value={adminStatus()}
												disabled={adminSaving()}
												onChange={(e) => {
													const v = e.currentTarget.value as RequestStatus;
													setAdminStatus(v);
													handleAdminUpdate({ status: v });
												}}
											>
												<For each={settings().requestStatuses}>
													{(o) => <option value={o.value}>{o.label}</option>}
												</For>
											</select>
										</div>

										<div class="flex flex-col gap-1">
											<label class="text-[11px] text-muted-foreground font-medium">Type</label>
											<select
												class="input text-[12px] h-8 px-2"
												value={adminType()}
												disabled={adminSaving()}
												onChange={(e) => {
													const v = e.currentTarget.value as RequestType;
													setAdminType(v);
													handleAdminUpdate({ type: v });
												}}
											>
												<For each={TYPE_OPTIONS}>
													{(o) => <option value={o.value}>{o.label}</option>}
												</For>
											</select>
										</div>

										<div class="flex flex-col gap-1">
											<label class="text-[11px] text-muted-foreground font-medium">Product</label>
											<select
												class="input text-[12px] h-8 px-2"
												value={adminProduct()}
												disabled={adminSaving()}
												onChange={(e) => {
													const v = e.currentTarget.value as RequestProduct;
													setAdminProduct(v);
													handleAdminUpdate({ product: v });
												}}
											>
												<For each={settings().products}>
													{(o) => <option value={o.value}>{o.label}</option>}
												</For>
											</select>
										</div>

										<Show when={adminStatus() === "accepted"}>
											<div class="flex flex-col gap-1">
												<label class="text-[11px] text-muted-foreground font-medium">Roadmap Stage</label>
												<select
													class="input text-[12px] h-8 px-2"
													value={adminKanban()}
													disabled={adminSaving()}
													onChange={(e) => {
														const v = e.currentTarget.value as KanbanStatus;
														setAdminKanban(v);
														handleAdminUpdate({ kanbanStatus: v });
													}}
												>
													<For each={settings().kanbanColumns}>
														{(o) => <option value={o.value}>{o.label}</option>}
													</For>
												</select>
											</div>
										</Show>

										<div class="flex flex-col gap-1">
											<label class="text-[11px] text-muted-foreground font-medium">Priority</label>
											<select
												class="input text-[12px] h-8 px-2"
												value={adminPriority()}
												disabled={adminSaving()}
												onChange={(e) => {
													const v = e.currentTarget.value as Priority | "";
													setAdminPriority(v);
													if (v) handleAdminUpdate({ priority: v });
												}}
											>
												<option value="">— None —</option>
												<For each={PRIORITY_OPTIONS}>
													{(o) => <option value={o.value}>{o.label}</option>}
												</For>
											</select>
										</div>

										{/* Assignee */}
										<div class="flex flex-col gap-1">
											<label class="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
												<IconUser class="h-3 w-3" />
												Assignee
											</label>
											<select
												class="input text-[12px] h-8 px-2"
												value={adminAssignee()}
												disabled={adminSaving() || members.loading}
												onChange={(e) => handleAssigneeChange(e.currentTarget.value)}
											>
												<option value="">— Unassigned —</option>
												<For each={members() ?? []}>
													{(m) => <option value={m.userId}>{m.name}</option>}
												</For>
											</select>
										</div>

										{/* Labels */}
										<div class="flex flex-col gap-1.5">
											<label class="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
												<IconTag class="h-3 w-3" />
												Labels
											</label>
											<Show when={currentLabelObjs().length > 0}>
												<div class="flex flex-wrap gap-1">
													<For each={currentLabelObjs()}>
														{(label) => (
															<span
																class="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-[11px] font-medium cursor-pointer group"
																style={{ "background-color": label.color + "22", color: label.color }}
																onClick={() => handleToggleLabel(label.id)}
																title="Click to remove"
															>
																{label.name}
																<IconX class="h-2.5 w-2.5 opacity-60 group-hover:opacity-100" />
															</span>
														)}
													</For>
												</div>
											</Show>
											<Show when={(allLabels() ?? []).length > 0}>
												<button
													type="button"
													onClick={() => setShowLabelPicker(v => !v)}
													class="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors self-start"
												>
													<IconPlus class="h-3 w-3" />
													{showLabelPicker() ? "Hide labels" : "Add label"}
												</button>
												<Show when={showLabelPicker()}>
													<div class="flex flex-col gap-0.5 mt-1 p-2 rounded-lg border border-border bg-background max-h-40 overflow-auto">
														<For each={availableLabels()}>
															{(label) => (
																<button
																	type="button"
																	onClick={() => handleToggleLabel(label.id)}
																	class="flex items-center gap-2 px-2 py-1.5 rounded text-[12px] text-left hover:bg-secondary transition-colors w-full"
																>
																	<span
																		class="w-2.5 h-2.5 rounded-full flex-shrink-0"
																		style={{ "background-color": label.color }}
																	/>
																	{label.name}
																</button>
															)}
														</For>
														<Show when={availableLabels().length === 0}>
															<p class="text-[11px] text-muted-foreground px-2 py-1">All labels applied</p>
														</Show>
													</div>
												</Show>
											</Show>
											<Show when={!allLabels.loading && (allLabels() ?? []).length === 0}>
												<p class="text-[11px] text-muted-foreground">No labels yet — create them in Admin → Labels.</p>
											</Show>
										</div>

										{/* Gitea actions */}
									<div class="border-t border-primary/20 pt-3 mt-1 flex flex-col gap-1.5">
										<label class="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
											<IconGitBranch class="h-3 w-3" />
											Gitea
										</label>
										<Show when={giteaError()}>
											<p class="text-[11px] text-destructive">{giteaError()}</p>
										</Show>
										<Show when={request().giteaIssueUrl}>
											<a
												href={request().giteaIssueUrl!}
												target="_blank"
												rel="noopener noreferrer"
												class="flex items-center gap-1 text-[11px] text-primary hover:text-primary/80 transition-colors"
											>
												<IconExternalLink class="h-3 w-3" />
												Issue #{request().giteaIssueNumber}
											</a>
										</Show>
										<Show
											when={request().giteaIssueUrl}
											fallback={
												<button
													type="button"
													disabled={giteaLoading()}
													onClick={() => handleGiteaAction("push")}
													class="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] font-medium text-foreground hover:bg-secondary transition-colors border border-border disabled:opacity-50"
												>
													<IconGitBranch class="h-3 w-3" />
													Push to Gitea
												</button>
											}
										>
											<button
												type="button"
												disabled={giteaLoading()}
												onClick={() => handleGiteaAction("push")}
												class="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] font-medium text-foreground hover:bg-secondary transition-colors border border-border disabled:opacity-50"
											>
												<IconRefreshCw class="h-3 w-3" />
												Sync to Gitea
											</button>
											<button
												type="button"
												disabled={giteaLoading()}
												onClick={() => handleGiteaAction("sync-labels")}
												class="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors border border-border disabled:opacity-50"
											>
												Sync Labels
											</button>
											<button
												type="button"
												disabled={giteaLoading()}
												onClick={() => handleGiteaAction("unlink")}
												class="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors border border-border hover:border-destructive/30 disabled:opacity-50"
											>
												Unlink Issue
											</button>
										</Show>
									</div>

									<div class="border-t border-primary/20 pt-3">
										<button
											type="button"
											onClick={handleDeleteRequest}
											class="w-full flex items-center justify-center gap-1.5 py-2 rounded-md text-[12px] font-semibold text-destructive hover:bg-destructive/10 transition-colors border border-destructive/30 hover:border-destructive/50"
										>
											<IconTrash class="h-3.5 w-3.5" />
											Delete Request
										</button>
									</div>
									</div>
								</Show>
							</div>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
}
