export function createAppearance(changed: () => void) {
	const state = {
		label: undefined as string | (() => string) | undefined,
		visible: true,
		disabled: false
	};
	const controller = {
		name(label: string | (() => string)) {
			state.label = label;
			changed();
			return this;
		},
		show() {
			state.visible = true;
			changed();
			return this;
		},
		hide() {
			state.visible = false;
			changed();
			return this;
		},
		enable() {
			state.disabled = false;
			changed();
			return this;
		},
		disable() {
			state.disabled = true;
			changed();
			return this;
		}
	};
	return { state, controller };
}

export function readLabel(label: string | (() => string) | undefined, fallback: string): string {
	return typeof label === 'function' ? label() : (label ?? fallback);
}
