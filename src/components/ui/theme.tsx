import type { ClassValue } from "clsx";
import clsx from "clsx";
import type { Component, JSX } from "solid-js";
import { createContext, createEffect, createSignal, For, onMount, Show, splitProps, useContext } from "solid-js";
import { unoMerge } from "unocss-merge";
import IconCheck from "~icons/lucide/check";

function cn(...classLists: ClassValue[]) {
	return unoMerge(clsx(classLists));
}

export interface ThemeVars {
	[key: string]: string;
}

export interface ThemeDefinition {
	id: string;
	name: string;
	description?: string;
	cssVars?: ThemeVars;
	extends?: string;
	font?: string;
	fontUrl?: string;
	fontSize?: string;
}

export interface ThemeConfig {
	themes: ThemeDefinition[];
	defaultTheme?: string;
	storageKey?: string;
	attribute?: "class" | "data-theme";
	syncAcrossTabs?: boolean;
}

interface ThemeContextValue {
	theme: () => string;
	setTheme: (themeId: string) => void;
	themes: () => ThemeDefinition[];
	currentTheme: () => ThemeDefinition | undefined;
	mounted: () => boolean;
}

const ThemeContext = createContext<ThemeContextValue>();

export interface ThemeProviderProps {
	children: JSX.Element;
	config: ThemeConfig;
}

export const ThemeProvider: Component<ThemeProviderProps> = (props) => {
	const config = props.config;
	const storageKey = config.storageKey || "theme";
	const attribute = config.attribute || "class";
	const syncAcrossTabs = config.syncAcrossTabs ?? true;

	const [themes] = createSignal<ThemeDefinition[]>(config.themes);
	const [theme, setThemeState] = createSignal<string>(config.defaultTheme || config.themes[0]?.id || "");
	const [mounted, setMounted] = createSignal(false);

	const setTheme = (themeId: string) => {
		if (!config.themes.some((t) => t.id === themeId)) return;
		setThemeState(themeId);
		if (typeof window !== "undefined") localStorage.setItem(storageKey, themeId);
	};

	const currentTheme = () => themes().find((t) => t.id === theme());

	const collectThemeVars = (themeId: string, visited = new Set<string>()): ThemeVars => {
		if (visited.has(themeId)) return {};
		visited.add(themeId);
		const themeDef = themes().find((t) => t.id === themeId);
		if (!themeDef) return {};
		let mergedVars: ThemeVars = themeDef.extends ? collectThemeVars(themeDef.extends, visited) : {};
		if (themeDef.cssVars) mergedVars = { ...mergedVars, ...themeDef.cssVars };
		if (themeDef.font) mergedVars["font-sans"] = themeDef.font;
		if (themeDef.fontSize) mergedVars["font-size"] = themeDef.fontSize;
		return mergedVars;
	};

	const collectFontUrl = (themeId: string, visited = new Set<string>()): string | undefined => {
		if (visited.has(themeId)) return undefined;
		visited.add(themeId);
		const t = themes().find((t) => t.id === themeId);
		if (!t) return undefined;
		if (t.fontUrl) return t.fontUrl;
		if (t.extends) return collectFontUrl(t.extends, visited);
		return undefined;
	};

	const applyTheme = (themeId: string) => {
		if (typeof document === "undefined") return;
		const themeDef = themes().find((t) => t.id === themeId);
		if (!themeDef) return;
		const root = document.documentElement;

		if (attribute === "class") {
			themes().forEach((t) => root.classList.remove(t.id));
			const themeChain: string[] = [];
			let currentId: string | undefined = themeId;
			const visited = new Set<string>();
			while (currentId && !visited.has(currentId)) {
				visited.add(currentId);
				themeChain.unshift(currentId);
				currentId = themes().find((t) => t.id === currentId)?.extends;
			}
			themeChain.forEach((id) => { if (id !== "dark") root.classList.add(id); });
		} else {
			root.setAttribute("data-theme", themeId);
		}

		document.getElementById("theme-vars-override")?.remove();
		const mergedVars = collectThemeVars(themeId);
		if (Object.keys(mergedVars).length > 0) {
			const style = document.createElement("style");
			style.id = "theme-vars-override";
			const { "font-size": fontSize, ...otherVars } = mergedVars;
			let cssContent = fontSize ? `html { font-size: ${fontSize}; }\n` : "";
			if (Object.keys(otherVars).length > 0) {
				const entries = Object.entries(otherVars)
					.map(([k, v]) => `  ${k.startsWith("--") ? k : `--${k}`}: ${v};`)
					.join("\n");
				cssContent += `:root {\n${entries}\n}`;
			}
			style.textContent = cssContent;
			document.head.appendChild(style);
		}

		document.getElementById("theme-font-link")?.remove();
		const fontUrl = collectFontUrl(themeId);
		if (fontUrl) {
			const link = document.createElement("link");
			link.id = "theme-font-link";
			link.rel = "stylesheet";
			link.href = fontUrl;
			document.head.appendChild(link);
		}
	};

	createEffect(() => { if (mounted()) applyTheme(theme()); });

	createEffect(() => {
		if (!mounted() || !syncAcrossTabs) return;
		const handler = (e: StorageEvent) => { if (e.key === storageKey && e.newValue) setThemeState(e.newValue); };
		window.addEventListener("storage", handler);
		return () => window.removeEventListener("storage", handler);
	});

	onMount(() => {
		const stored = localStorage.getItem(storageKey);
		if (stored && config.themes.some((t) => t.id === stored)) {
			setThemeState(stored);
			applyTheme(stored);
		} else {
			applyTheme(theme());
		}
		setMounted(true);
	});

	return (
		<ThemeContext.Provider value={{ theme, setTheme, themes, currentTheme, mounted }}>
			{props.children}
		</ThemeContext.Provider>
	);
};

export function useTheme() {
	const ctx = useContext(ThemeContext);
	if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
	return ctx;
}

export function useThemeSafe() {
	return useContext(ThemeContext);
}

export interface ThemeSwitcherProps {
	class?: string;
	showDescription?: boolean;
	renderButton?: (theme: ThemeDefinition, isActive: boolean) => JSX.Element;
}

export const ThemeSwitcher: Component<ThemeSwitcherProps> = (props) => {
	const { themes, theme: currentThemeId, setTheme, mounted } = useTheme();
	const [local, others] = splitProps(props, ["class", "showDescription", "renderButton"]);

	return (
		<Show when={mounted()} fallback={<div class="animate-pulse h-20 w-full bg-muted/50 rounded" />}>
			<div class={cn("flex flex-col gap-2", local.class)} {...others}>
				<For each={themes()}>
					{(themeDef) => {
						const isActive = currentThemeId() === themeDef.id;
						if (local.renderButton) {
							return <button type="button" onClick={() => setTheme(themeDef.id)}>{local.renderButton(themeDef, isActive)}</button>;
						}
						return (
							<button
								type="button"
								onClick={() => setTheme(themeDef.id)}
								class={cn(
									"flex flex-col items-start gap-1 p-3 rounded-lg border-2 transition-all text-left",
									"hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
									isActive ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/50",
								)}
							>
								<div class="flex items-center justify-between w-full">
									<span class="font-medium">{themeDef.name}</span>
									<Show when={isActive}><IconCheck class="size-4 text-primary" /></Show>
								</div>
								<Show when={local.showDescription && themeDef.description}>
									<span class="text-xs text-muted-foreground">{themeDef.description}</span>
								</Show>
							</button>
						);
					}}
				</For>
			</div>
		</Show>
	);
};

export const themeScript = (config: ThemeConfig) => {
	const storageKey = config.storageKey || "theme";
	const attribute = config.attribute || "class";
	const defaultTheme = config.defaultTheme || config.themes[0]?.id || "";
	const themeIds = config.themes.map((t) => t.id);
	return `(function(){try{var t=localStorage.getItem('${storageKey}');var v=${JSON.stringify(themeIds)};if(!t||v.indexOf(t)===-1)t='${defaultTheme}';if('${attribute}'==='class'){if(t!=='dark')document.documentElement.classList.add(t);}else{document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;
};

export { ThemeProvider as Theme };
