export type RequestType = "feature" | "idea" | "bug";
export type RequestStatus = "open" | "accepted" | "denied" | "already_exists";
export type RequestProduct = string;
export type KanbanStatus = string;
export type Priority = "low" | "medium" | "high";

export interface Label {
	id: number;
	name: string;
	color: string;
}

export interface RequestSummary {
	id: number;
	type: RequestType;
	status: RequestStatus;
	product: RequestProduct;
	title: string;
	description: string;
	userId: string;
	assigneeId: string | null;
	submittedAt: string;
	voteCount: number;
	commentCount: number;
	userVote: number | null;
	authorName: string;
	authorImage: string | null;
}

export interface RequestDetail extends RequestSummary {
	updatedAt: string;
	kanbanStatus: KanbanStatus | null;
	priority: Priority | null;
	projectId: number | null;
	assigneeName: string | null;
	assigneeImage: string | null;
	labels: Label[];
	giteaIssueNumber: number | null;
	giteaIssueUrl: string | null;
}

export interface RoadmapItem {
	id: number;
	type: RequestType;
	product: RequestProduct;
	title: string;
	priority: Priority | null;
	kanbanStatus: KanbanStatus | null;
	submittedAt: string;
	voteCount: number;
	authorName: string;
	authorImage: string | null;
}

export interface RoadmapData {
	columns: Record<string, RoadmapItem[]>;
}

export interface Comment {
	id: number;
	body: string;
	userId: string;
	isInternal: boolean;
	createdAt: string;
	authorName: string;
	authorImage: string | null;
}

export interface ActivityEntry {
	id: number;
	type: string;
	metadata: Record<string, unknown> | null;
	createdAt: string;
	userId: string;
	authorName: string;
	authorImage: string | null;
}

export interface OrgMember {
	id: string;
	userId: string;
	role: "owner" | "admin" | "member";
	createdAt: number;
	name: string;
	email: string;
	image: string | null;
}

export interface Invitation {
	id: string;
	email: string;
	role: string;
	status: string;
	expiresAt: number;
	createdAt: number;
	inviterName: string;
}

export interface Project {
	id: number;
	slug: string;
	name: string;
	description: string | null;
	icon: string | null;
	color: string | null;
	isPrivate: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface Stats {
	openRequests: number;
	openBugs: number;
	openIdeas: number;
	inProgress: number;
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(path, init);
	if (!res.ok) {
		const err = await res.json().catch(() => ({ error: "Request failed" }));
		throw new Error((err as { error: string }).error ?? "Request failed");
	}
	return res.json() as Promise<T>;
}

// ── Requests ──────────────────────────────────────────────────────────────────

export function fetchRequests(params: {
	type?: string;
	status?: string;
	product?: string;
	q?: string;
	sort?: string;
	excludeKanban?: string;
}): Promise<RequestSummary[]> {
	const qs = new URLSearchParams();
	if (params.type) qs.set("type", params.type);
	if (params.status) qs.set("status", params.status);
	if (params.product) qs.set("product", params.product);
	if (params.q) qs.set("q", params.q);
	if (params.sort) qs.set("sort", params.sort);
	if (params.excludeKanban) qs.set("excludeKanban", params.excludeKanban);
	return apiFetch<RequestSummary[]>(`/api/requests?${qs}`);
}

export function fetchRequest(id: number): Promise<{ request: RequestDetail; comments: Comment[] }> {
	return apiFetch(`/api/requests/${id}`);
}

export function fetchRequestActivity(id: number): Promise<ActivityEntry[]> {
	return apiFetch(`/api/requests/${id}/activity`);
}

export function createRequest(data: {
	type: RequestType;
	product: RequestProduct;
	title: string;
	description: string;
}): Promise<{ id: number }> {
	return apiFetch("/api/requests", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

export function castVote(requestId: number, value: 1 | -1): Promise<{ ok: boolean }> {
	return apiFetch(`/api/requests/${requestId}/vote`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ value }),
	});
}

export function removeVote(requestId: number): Promise<{ ok: boolean }> {
	return apiFetch(`/api/requests/${requestId}/vote`, { method: "DELETE" });
}

export function postComment(requestId: number, body: string, isInternal?: boolean): Promise<Comment> {
	return apiFetch(`/api/requests/${requestId}/comments`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ body, isInternal: isInternal ?? false }),
	});
}

export function fetchStats(): Promise<Stats> {
	return apiFetch("/api/stats");
}

export function fetchRoadmap(): Promise<RoadmapData> {
	return apiFetch("/api/roadmap");
}

// ── Admin — requests ──────────────────────────────────────────────────────────

export function adminUpdateRequest(
	id: number,
	data: Partial<{
		status: RequestStatus;
		type: RequestType;
		product: RequestProduct;
		kanbanStatus: KanbanStatus;
		priority: Priority;
		assigneeId: string | null;
		projectId: number | null;
	}>,
): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/requests/${id}`, {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

export function adminSetRequestLabels(id: number, labelIds: number[]): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/requests/${id}`, {
		method: "PUT",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ labelIds }),
	});
}

export function adminDeleteRequest(id: number): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/requests/${id}`, { method: "DELETE" });
}

export function adminDeleteComment(id: number): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/comments/${id}`, { method: "DELETE" });
}

// ── Admin — members ───────────────────────────────────────────────────────────

export function fetchMembers(): Promise<OrgMember[]> {
	return apiFetch("/api/admin/members");
}

export function updateMemberRole(memberId: string, role: OrgMember["role"]): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/members/${memberId}`, {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ role }),
	});
}

export function removeMember(memberId: string): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/members/${memberId}`, { method: "DELETE" });
}

// ── Admin — invitations ───────────────────────────────────────────────────────

export function fetchInvitations(): Promise<Invitation[]> {
	return apiFetch("/api/admin/invitations");
}

export function sendInvitation(email: string, role: string): Promise<{ ok: boolean; invitationId: string; inviteUrl: string; emailSent: boolean }> {
	return apiFetch("/api/admin/invitations", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email, role }),
	});
}

export function cancelInvitation(id: string): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/invitations/${id}`, { method: "DELETE" });
}

// ── Invitation accept ─────────────────────────────────────────────────────────

export function fetchInvitation(id: string): Promise<{
	id: string;
	email: string;
	role: string;
	status: string;
	expiresAt: number;
	expired: boolean;
	inviterName: string;
	orgName: string;
}> {
	return apiFetch(`/api/invitations/${id}`);
}

export function acceptInvitation(id: string): Promise<{ ok: boolean }> {
	return apiFetch(`/api/invitations/${id}`, { method: "POST" });
}

// ── Admin — projects ──────────────────────────────────────────────────────────

export function fetchAdminProjects(): Promise<Project[]> {
	return apiFetch("/api/admin/projects");
}

export function createProject(data: Partial<Project> & { name: string }): Promise<Project> {
	return apiFetch("/api/admin/projects", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

export function updateProject(id: number, data: Partial<Project>): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/projects/${id}`, {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

export function deleteProject(id: number): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/projects/${id}`, { method: "DELETE" });
}

// ── Admin — labels ────────────────────────────────────────────────────────────

export function fetchAdminLabels(): Promise<Label[]> {
	return apiFetch("/api/admin/labels");
}

export function createLabel(data: { name: string; color: string }): Promise<{ id: number }> {
	return apiFetch("/api/admin/labels", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

export function updateLabel(id: number, data: Partial<{ name: string; color: string }>): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/labels/${id}`, {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(data),
	});
}

export function deleteLabel(id: number): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/labels/${id}`, { method: "DELETE" });
}

// ── Admin — Gitea ─────────────────────────────────────────────────────────────

export function adminGiteaSync(
	requestId: number,
	action: "push" | "sync-labels" | "close" | "reopen" | "unlink",
): Promise<{ ok: boolean }> {
	return apiFetch(`/api/admin/requests/${requestId}/gitea`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ action }),
	});
}

export function adminRegisterGiteaWebhook(): Promise<{ ok: boolean; hookId: number }> {
	return apiFetch("/api/admin/gitea/webhook", { method: "POST" });
}

export function adminDeleteGiteaWebhook(): Promise<{ ok: boolean }> {
	return apiFetch("/api/admin/gitea/webhook", { method: "DELETE" });
}
