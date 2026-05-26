import { Dialog as ArkDialog } from "@ark-ui/solid";
import type { DialogInteractOutsideEvent } from "@ark-ui/solid/dialog";
import type { ClassValue } from "clsx";
import clsx from "clsx";
import { createSignal, type JSX, mergeProps, children as resolveChildren, Show, splitProps } from "solid-js";
import { Portal } from "solid-js/web";
import { Motion, Presence } from "solid-motionone";
import { unoMerge } from "unocss-merge";
import IconX from "~icons/lucide/x";

function cn(...classLists: ClassValue[]) {
	return unoMerge(clsx(classLists));
}

export function createDialogState() {
	const [open, setOpen] = createSignal(false);
	return { open: () => setOpen(true), close: () => setOpen(false), toggle: () => setOpen(!open()), isOpen: open, setOpen };
}

interface DialogProps {
	children?: JSX.Element;
	open?: boolean;
	onOpenChange?: (details: { open: boolean }) => void;
	closeOnInteractOutside?: boolean;
	closeOnEscape?: boolean;
	modal?: boolean;
	role?: "dialog" | "alertdialog";
	preventScroll?: boolean;
	trapFocus?: boolean;
	lazyMount?: boolean;
	unmountOnExit?: boolean;
	initialFocusEl?: () => HTMLElement | null;
	finalFocusEl?: () => HTMLElement | null;
	onEscapeKeyDown?: (event: KeyboardEvent) => void;
	onInteractOutside?: (event: DialogInteractOutsideEvent) => void;
}

export const Dialog = (props: DialogProps) => {
	const merged = mergeProps({ defaultOpen: false }, props);
	return <ArkDialog.Root {...merged}>{merged.children}</ArkDialog.Root>;
};

export const DialogTrigger = (props: { children?: JSX.Element }) => {
	const resolved = resolveChildren(() => props.children);
	return (
		<ArkDialog.Context>
			{(context) => (
				// biome-ignore lint/a11y/noStaticElementInteractions: transparent wrapper
				// biome-ignore lint/a11y/useKeyWithClickEvents: child handles keyboard
				<div onClick={() => context().setOpen(true)} style={{ display: "contents" }}>
					{resolved()}
				</div>
			)}
		</ArkDialog.Context>
	);
};

export const DialogContent = (props: { children?: JSX.Element; class?: string }) => {
	const [local, others] = splitProps(props, ["children", "class"]);
	return (
		<Portal>
			<ArkDialog.Context>
				{(context) => (
					<Presence exitBeforeEnter>
						<Show when={context().open}>
							<Motion.div
								initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
								transition={{ duration: 0.2, easing: "ease-out" }}
								class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm"
							/>
						</Show>
					</Presence>
				)}
			</ArkDialog.Context>
			<ArkDialog.Positioner class="fixed inset-0 z-50 flex items-center justify-center p-4">
				<ArkDialog.Context>
					{(context) => (
						<Presence exitBeforeEnter>
							<Show when={context().open}>
								<Motion.div
									initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
									exit={{ opacity: 0, scale: 0.95 }}
									transition={{ duration: 0.3, easing: [0.16, 1, 0.3, 1] }}
								>
									<ArkDialog.Content
										class={cn("relative w-full max-w-lg rounded-lg bg-background border border-border p-6 shadow-lg", local.class)}
										{...others}
									>
										<DialogCloseTrigger />
										{local.children}
									</ArkDialog.Content>
								</Motion.div>
							</Show>
						</Presence>
					)}
				</ArkDialog.Context>
			</ArkDialog.Positioner>
		</Portal>
	);
};

export const DialogTitle = (props: { children?: JSX.Element; class?: string }) => {
	const [local, others] = splitProps(props, ["class"]);
	return <ArkDialog.Title class={cn("text-lg font-semibold text-foreground", local.class)} {...others} />;
};

export const DialogDescription = (props: { children?: JSX.Element; class?: string }) => {
	const [local, others] = splitProps(props, ["class"]);
	return <ArkDialog.Description class={cn("text-sm text-muted-foreground mt-2", local.class)} {...others} />;
};

export const DialogCloseTrigger = (props: { children?: JSX.Element; class?: string }) => {
	const [local, others] = splitProps(props, ["children", "class"]);
	return (
		<ArkDialog.CloseTrigger
			class={cn("absolute right-6 top-6 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none disabled:pointer-events-none", local.class)}
			{...others}
		>
			{local.children || (<><IconX class="h-4 w-4" /><span class="sr-only">Close</span></>)}
		</ArkDialog.CloseTrigger>
	);
};

export const DialogFooter = (props: { children?: JSX.Element; class?: string }) => (
	<div class={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:gap-2 mt-6", props.class)}>{props.children}</div>
);

export const DialogClose = (props: { children?: JSX.Element }) => (
	<ArkDialog.CloseTrigger>{props.children}</ArkDialog.CloseTrigger>
);

export default Dialog;
