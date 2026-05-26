import { A } from "@solidjs/router";
import { For, Show } from "solid-js";
import { signOut, signInWithDiscord, useSession } from "@/lib/auth-client";
import { useSettingsContext } from "@/lib/settings";
import IconActivity from "~icons/lucide/activity";
import IconBug from "~icons/lucide/bug";
import IconLightbulb from "~icons/lucide/lightbulb";
import IconMap from "~icons/lucide/map";
import IconPackage from "~icons/lucide/package";
import IconShield from "~icons/lucide/shield";
import { Button } from "./index";
import { useThemeSafe } from "./ui/theme";
import IconMoon from "~icons/lucide/moon";
import IconSun from "~icons/lucide/sun";

const links = [
	{ href: "/features", label: "Features", icon: IconActivity },
	{ href: "/bugs", label: "Bugs", icon: IconBug },
	{ href: "/ideas", label: "Ideas", icon: IconLightbulb },
	{ href: "/roadmap", label: "Roadmap", icon: IconMap },
	{ href: "/releases", label: "Releases", icon: IconPackage },
];

export default function Navbar() {
	const session = useSession();
	const user = () => session()?.data?.user;
	const isAdmin = () => (user() as { role?: string } | undefined)?.role === "admin";
	const themeCtx = useThemeSafe();
	const isDark = () => themeCtx?.theme() === "dark";
	const toggleTheme = () => themeCtx?.setTheme(isDark() ? "light" : "dark");

	const { settings } = useSettingsContext();

	return (
		<nav class="flex items-center justify-between h-[52px] px-5 bg-background border-b border-border flex-shrink-0">
			<div class="flex items-center gap-2.5">
				<A href="/" class="flex items-center gap-2 no-underline">
					<Show
						when={settings().orgLogo}
						fallback={<IconActivity class="h-5 w-5 text-primary" />}
					>
						<img src={settings().orgLogo!} alt="" class="h-6 w-6 rounded object-cover flex-shrink-0" />
					</Show>
					<span class="text-foreground text-[15px] font-semibold tracking-tight">{settings().orgName}</span>
				</A>
				<span class="text-[10px] font-semibold tracking-widest text-muted-foreground bg-secondary border border-border px-1.5 py-0.5 rounded uppercase">
					Alpha
				</span>
			</div>

			<div class="flex items-center gap-0.5">
				<For each={links}>{(link) => (
					<A
						href={link.href}
						class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-150 no-underline"
						activeClass="text-foreground bg-accent"
					>
						<link.icon class="h-3.5 w-3.5" />
						{link.label}
					</A>
				)}</For>
				<Show when={isAdmin()}>
					<A
						href="/admin"
						class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-150 no-underline"
						activeClass="text-foreground bg-accent"
					>
						<IconShield class="h-3.5 w-3.5" />
						Admin
					</A>
				</Show>
			</div>

			<div class="flex items-center gap-2.5">
				<button
					type="button"
					onClick={toggleTheme}
					class="flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-150"
					aria-label="Toggle theme"
				>
					<Show when={isDark()} fallback={<IconMoon class="h-4 w-4" />}>
						<IconSun class="h-4 w-4" />
					</Show>
				</button>
				<Show when={user()} fallback={
					<Button size="sm" onClick={signInWithDiscord} class="gap-1.5">
						<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.03.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03z" />
						</svg>
						Sign in
					</Button>
				}>
					<div class="flex items-center gap-2">
						<Show when={user()?.image}>
							<img src={user()!.image!} alt="" class="w-7 h-7 rounded-full object-cover" />
						</Show>
						<span class="text-[13px] text-muted-foreground">{user()?.name}</span>
					</div>
					<Button variant="outline" size="sm" onClick={() => signOut()}>Sign out</Button>
				</Show>
			</div>
		</nav>
	);
}
