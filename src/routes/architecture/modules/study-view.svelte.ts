import type { View, ViewFit } from '$lib/scene/stage';
import type { GroundPointer } from '$lib/scene/stage-view';
import type { Display, Drawable } from '$lib/scene/surface';
import type { Snippet } from 'svelte';
import { readStudyDisplay, readStudyScheme, type SchemeId } from './study-display';

export type { SchemeId } from './study-display';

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
	display = $state<Display>(readStudyDisplay(null));
	scheme = $state<SchemeId>(readStudyScheme(null));
	/** Unset face lighting inherits the stage values. */
	lighting = $state<Drawable['faces']>();

	setSearchParams(params: Pick<URLSearchParams, 'get'>) {
		this.display = readStudyDisplay(params.get('display'));
		this.scheme = readStudyScheme(params.get('scheme'));
	}
}
