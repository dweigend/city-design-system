import type { View, ViewFit } from '$lib/scene/stage';
import type { GroundPointer } from '$lib/scene/stage-view';
import type { Display, Drawable } from '$lib/scene/surface';
import type { Snippet } from 'svelte';

type Panel = Snippet<[portalTo: HTMLElement | undefined]>;

/** Sandbox output and controls consumed by the view shell. */
export type StudySandboxView = {
	drawables: readonly Drawable[];
	fit: ViewFit;
	onGroundPointer: (pointer: GroundPointer) => void;
	settingsOpen: boolean;
	setSettingsOpen: (open: boolean) => void;
	graphOpen: boolean;
	graph: Panel;
	quick: Panel;
	primary: Panel;
	sections: Panel;
};

/** View defaults for the open module study. */
export class StudyView {
	view = $state<View>('iso');
	display = $state<Display>('normal');
	/** An unset scheme inherits the document palette. */
	scheme = $state<string>();
	/** Unset face lighting inherits the stage values. */
	lighting = $state<Drawable['faces']>();
}
