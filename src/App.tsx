import type { ParentProps } from "solid-js";
import { createEffect, createResource } from "solid-js";
import { Router, Route, Navigate } from "@solidjs/router";
import { ThemeProvider } from "@/components/ui/theme";
import Navbar from "@/components/Navbar";
import Features from "@/pages/Features";
import Bugs from "@/pages/Bugs";
import Ideas from "@/pages/Ideas";
import Roadmap from "@/pages/Roadmap";
import Releases from "@/pages/Releases";
import RequestDetail from "@/pages/RequestDetail";
import Admin from "@/pages/Admin";
import InviteAccept from "@/pages/InviteAccept";
import { fetchSettings, DEFAULT_SETTINGS, SettingsContext, applyAccentColor } from "@/lib/settings";

function Layout(props: ParentProps) {
	return (
		<div class="flex flex-col h-screen">
			<Navbar />
			<main class="flex flex-1 overflow-hidden">
				{props.children}
			</main>
		</div>
	);
}

export default function App() {
	const themeConfig = {
		storageKey: "traverse-theme",
		attribute: "class" as const,
		defaultTheme: "dark",
		themes: [
			{ id: "dark", name: "Dark" },
			{ id: "light", name: "Light" },
		],
	};

	const [appSettings, { refetch }] = createResource(fetchSettings);

	createEffect(() => {
		const s = appSettings();
		if (s) applyAccentColor(s.accentColor);
	});

	return (
		<ThemeProvider config={themeConfig}>
			<SettingsContext.Provider value={{ settings: () => appSettings() ?? DEFAULT_SETTINGS, refetch }}>
				<Router root={Layout}>
					<Route path="/" component={() => <Navigate href="/features" />} />
					<Route path="/features" component={Features} />
					<Route path="/bugs" component={Bugs} />
					<Route path="/ideas" component={Ideas} />
					<Route path="/roadmap" component={Roadmap} />
					<Route path="/releases" component={Releases} />
					<Route path="/requests/:id" component={RequestDetail} />
					<Route path="/admin" component={Admin} />
					<Route path="/invite/:id" component={InviteAccept} />
				</Router>
			</SettingsContext.Provider>
		</ThemeProvider>
	);
}
