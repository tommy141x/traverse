import { useNavigate, useParams } from "@solidjs/router";
import { createResource, createSignal, Show } from "solid-js";
import { Button } from "@/components";
import { fetchInvitation, acceptInvitation } from "@/lib/api";
import { useSession, signInWithDiscord } from "@/lib/auth-client";
import { useSettings } from "@/lib/settings";
import IconShield from "~icons/lucide/shield";
import IconCheck from "~icons/lucide/check";
import IconX from "~icons/lucide/x";
import IconClock from "~icons/lucide/clock";

export default function InviteAccept() {
	const params = useParams<{ id: string }>();
	const navigate = useNavigate();
	const session = useSession();
	const settings = useSettings();
	const isAuthed = () => !!session()?.data?.user;

	const [invitation] = createResource(() => params.id, fetchInvitation);
	const [accepting, setAccepting] = createSignal(false);
	const [accepted, setAccepted] = createSignal(false);
	const [acceptError, setAcceptError] = createSignal<string | null>(null);

	async function handleAccept() {
		if (!params.id) return;
		setAccepting(true);
		setAcceptError(null);
		try {
			await acceptInvitation(params.id);
			setAccepted(true);
			setTimeout(() => navigate("/features", { replace: true }), 2000);
		} catch (err) {
			setAcceptError((err as Error).message ?? "Failed to accept invitation");
		} finally {
			setAccepting(false);
		}
	}

	return (
		<div class="flex-1 flex items-center justify-center px-4">
			<div class="w-full max-w-md">

				{/* Loading */}
				<Show when={invitation.loading}>
					<div class="rounded-xl border border-border bg-card p-8 flex flex-col items-center gap-3">
						<div class="h-5 w-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
						<p class="text-[13px] text-muted-foreground">Loading invitation…</p>
					</div>
				</Show>

				{/* Error loading */}
				<Show when={invitation.error && !invitation.loading}>
					<div class="rounded-xl border border-border bg-card p-8 flex flex-col items-center gap-4 text-center">
						<div class="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center">
							<IconX class="h-6 w-6 text-destructive" />
						</div>
						<div>
							<h1 class="text-[18px] font-bold text-foreground mb-1">Invitation not found</h1>
							<p class="text-[13px] text-muted-foreground">This invitation link is invalid or has already been used.</p>
						</div>
						<Button variant="outline" onClick={() => navigate("/features")}>Go to Home</Button>
					</div>
				</Show>

				{/* Invitation loaded */}
				<Show when={invitation()}>
					{(inv) => (
						<div class="rounded-xl border border-border bg-card overflow-hidden">
							{/* Header */}
							<div class="bg-primary/5 border-b border-border px-6 py-5 flex items-center gap-3">
								<div class="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
									<IconShield class="h-5 w-5 text-primary" />
								</div>
								<div>
									<p class="text-[12px] text-muted-foreground">You've been invited to</p>
									<p class="text-[16px] font-bold text-foreground">{inv().orgName || settings.orgName}</p>
								</div>
							</div>

							<div class="px-6 py-5 flex flex-col gap-4">
								{/* Expiry / status banner */}
								<Show when={inv().expired || inv().status !== "pending"}>
									<div class="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
										<IconClock class="h-4 w-4 text-destructive flex-shrink-0" />
										<p class="text-[13px] text-destructive">
											{inv().expired ? "This invitation has expired." : "This invitation is no longer valid."}
										</p>
									</div>
								</Show>

								{/* Details */}
								<Show when={!inv().expired && inv().status === "pending"}>
									<div class="flex flex-col gap-2 text-[13px]">
										<div class="flex justify-between">
											<span class="text-muted-foreground">Invited by</span>
											<span class="text-foreground font-medium">{inv().inviterName}</span>
										</div>
										<div class="flex justify-between">
											<span class="text-muted-foreground">Role</span>
											<span class="text-foreground font-medium capitalize">{inv().role}</span>
										</div>
										<div class="flex justify-between">
											<span class="text-muted-foreground">For email</span>
											<span class="text-foreground font-medium">{inv().email}</span>
										</div>
										<div class="flex justify-between">
											<span class="text-muted-foreground">Expires</span>
											<span class="text-foreground">{new Date(inv().expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
										</div>
									</div>
								</Show>

								{/* Accepted state */}
								<Show when={accepted()}>
									<div class="flex flex-col items-center gap-3 py-2 text-center">
										<div class="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
											<IconCheck class="h-6 w-6 text-primary" />
										</div>
										<div>
											<p class="text-[15px] font-bold text-foreground">Welcome aboard!</p>
											<p class="text-[13px] text-muted-foreground mt-1">Redirecting you to the portal…</p>
										</div>
									</div>
								</Show>

								{/* Action area */}
								<Show when={!accepted() && !inv().expired && inv().status === "pending"}>
									<Show
										when={isAuthed()}
										fallback={
											<div class="flex flex-col gap-3">
												<p class="text-[13px] text-muted-foreground text-center">
													Sign in with your Discord account to accept this invitation.
												</p>
												<Button class="w-full" onClick={signInWithDiscord}>
													Sign in with Discord
												</Button>
											</div>
										}
									>
										<Show when={acceptError()}>
											<p class="text-[12px] text-destructive">{acceptError()}</p>
										</Show>
										<Button class="w-full" onClick={handleAccept} loading={accepting()}>
											Accept Invitation
										</Button>
										<p class="text-[11px] text-muted-foreground text-center">
											Signed in as <span class="font-medium text-foreground">{session()?.data?.user?.name}</span>
										</p>
									</Show>
								</Show>

								{/* Expired / invalid fallback */}
								<Show when={inv().expired || inv().status !== "pending"}>
									<Button variant="outline" class="w-full" onClick={() => navigate("/features")}>
										Go to Home
									</Button>
								</Show>
							</div>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
}
