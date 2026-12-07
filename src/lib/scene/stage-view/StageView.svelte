<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Vec2 } from '../../core/geometry';
	import {
		Stage,
		stageNavigation,
		type Display,
		type Presentation,
		type StageSlot,
		type StageInstance,
		type View,
		type ViewFit,
		type Viewport
	} from '../stage';
	import type { GroundPointer } from './ground-pointer';
	import type { Drawable } from '../surface';

	interface Props {
		drawables: readonly Drawable[];
		view: View;
		display: Display;
		year?: number;
		label: string;
		landscape?: boolean;
		fit?: ViewFit;
		/** Submit content updates before the next browser frame. */
		flushOnShow?: boolean;
		interactive?: boolean;
		presentation?: Presentation;
		onViewport?: (viewport: Viewport) => void;
		/** Observes the drawable list after the stage successfully renders it. The second argument is
		 * the canvas holding the image just rendered; it is valid to copy during this call only. */
		onRender?: (drawables: readonly Drawable[], frame: HTMLCanvasElement) => void;
		onUnavailable?: () => void;
		/** Shared by views that replace each other in one place: this view opens its stage only
		 * after the previous view of the slot deleted its own. Read once, when the view mounts. */
		slot?: StageSlot;
		onGroundPointer?: (pointer: GroundPointer) => void;
		/** Set true for primary-drag pan, or false to reserve primary drag for a tool. */
		panOnDrag?: boolean;
		/** Use single-touch orbit even when primary mouse drag pans. */
		touchOrbit?: boolean;
		/** Keep unmodified primary presses within this CSS pixel distance available as taps. */
		dragSlopPx?: number;
		/** The host can reserve R for its own shortcut. */
		resetKey?: boolean;
		/** Receives the camera reset while navigation is active, and undefined when it ends, so
		 * a host can offer the reset outside the canvas. */
		onCameraReset?: (reset: (() => void) | undefined) => void;
		onPartTransform?: (set: StageInstance['setPartTransform'] | undefined) => void;
		onAfterShow?: () => void;
		/** Budgeted work run at the start of each frame while `run` returns true. Pass a new object
		 * to restart it after it finished. */
		frameWork?: Readonly<{ run: () => boolean }>;
	}

	let {
		drawables,
		view,
		display,
		year,
		label,
		landscape = false,
		fit,
		flushOnShow,
		interactive = true,
		presentation,
		onViewport,
		onRender,
		onUnavailable,
		slot,
		onGroundPointer,
		panOnDrag,
		touchOrbit,
		dragSlopPx,
		resetKey = true,
		onCameraReset,
		onPartTransform,
		onAfterShow,
		frameWork
	}: Props = $props();
	let canvas = $state<HTMLCanvasElement>();
	let stage = $state.raw<Awaited<ReturnType<typeof Stage.create>>>();
	let unavailable = $state(false);
	let navigation = $state.raw<ReturnType<typeof stageNavigation>>();
	let interaction = $state.raw<ViewFit>({});
	let displayed: readonly Drawable[] | undefined;
	const origin = /* Exact arithmetic: a missing offset adds no pan. */ [0, 0] as const;
	function combine(value: ViewFit) {
		const base = fit ?? {};
		const [x, y] = base.offset ?? origin;
		const [dx, dy] = value.offset ?? origin;
		return {
			...base,
			...value,
			zoom: (base.zoom ?? 1) * (value.zoom ?? 1),
			offset: [x + dx, y + dy] as const
		};
	}
	function groundPointer(event: PointerEvent) {
		if (!canvas || !stage || !onGroundPointer || navigation?.owns(event.pointerId)) return;
		const { left, top, width, height } = canvas.getBoundingClientRect();
		const offset: Vec2 = [event.clientX - left - width / 2, event.clientY - top - height / 2];
		onGroundPointer({
			event,
			ground: stage.pickGround(offset),
			ray: stage.readRay(offset),
			displayed,
			canvas
		});
	}

	const cameraFit = $derived(combine(interaction));

	onMount(() => {
		if (!canvas) return;
		const target = canvas;
		const listeners = new AbortController();
		// Navigation claims in capture. Subscribe here before its release listeners so
		// the ground tool can still check ownership on up, cancel and lost capture.
		for (const type of [
			'pointerdown',
			'pointermove',
			'pointerup',
			'pointercancel',
			'lostpointercapture'
		] as const)
			target.addEventListener(type, groundPointer, { signal: listeners.signal });
		let mounted = true;
		let openedStage: typeof stage;
		let resize: ResizeObserver | undefined;
		const create = () =>
			Stage.create({
				canvas: target,
				landscape,
				fit,
				flushOnShow,
				onViewport: (value) => onViewport?.(value),
				onRender: (shown) => {
					displayed = shown;
					onRender?.(shown, target);
				}
			});
		// In a slot the stage waits until the stage it replaces has released its device.
		const turn = untrack(() => slot)?.take();
		const started: Promise<typeof stage> = turn
			? turn.ready.then(() => (mounted ? create() : undefined))
			: create();
		const opening = started.then(
			(opened) => {
				if (!opened) return;
				if (!mounted) return opened.delete();
				openedStage = opened;
				let initial = flushOnShow ? target.getBoundingClientRect() : undefined;
				const resizeStage = ({ width, height }: DOMRectReadOnly) => {
					opened.resize(width, height);
					// Size the drawing buffer before publishing its first render.
					stage = opened;
				};
				if (initial?.width && initial.height) resizeStage(initial);
				else initial = undefined;
				resize = new ResizeObserver(([{ contentRect }]) => {
					if (initial?.width !== contentRect.width || initial.height !== contentRect.height)
						resizeStage(contentRect);
					initial = undefined;
				});
				resize.observe(target);
			},
			() => {
				if (!mounted) return;
				unavailable = true;
				onUnavailable?.();
			}
		);
		return () => {
			mounted = false;
			listeners.abort();
			resize?.disconnect();
			const deleted = openedStage?.delete();
			// A stage still opening deletes itself; the turn ends after either deletion.
			turn?.close(Promise.all([opening, deleted]));
		};
	});

	$effect(() => {
		if (!canvas || !stage || !interactive) return;
		const opened = stage;
		const next = stageNavigation(
			canvas,
			() => opened.readViewport().metersPerPixel,
			(value) => (interaction = value),
			(value) => opened.readFrame(combine(value)),
			() => panOnDrag,
			{ wheelRequiresFocus: true, resetKey, touchOrbit: () => touchOrbit ?? false, dragSlopPx }
		);
		navigation = next;
		// Read the callback once: props must not be read again while the view tears down.
		const publish = untrack(() => onCameraReset);
		publish?.(next.reset);
		return () => {
			publish?.(undefined);
			next.delete();
		};
	});
	$effect.pre(() => {
		void fit;
		void view;
		untrack(() => navigation?.reset());
	});
	$effect(() => {
		if (!stage) return;
		const publish = onPartTransform;
		const opened = stage;
		publish?.((id, transform) => opened.setPartTransform(id, transform));
		return () => publish?.(undefined);
	});
	$effect(() => {
		if (!stage) return;
		stage.show(drawables, presentation);
		untrack(() => onAfterShow?.());
	});
	$effect(() => stage?.setWork(frameWork?.run));
	$effect(() => stage?.setView(view));
	$effect(() => stage?.setDisplay(display));
	$effect(() => stage?.setYear(year));
	$effect(() => stage?.setFit(cameraFit));
</script>

<div class="frame stage-view">
	{#if unavailable}
		<p class="small" role="status">Use a browser with WebGPU to see this view.</p>
	{:else}
		<canvas
			class:stage-interactive={interactive}
			class:stage-paint={Boolean(onGroundPointer) && panOnDrag === false}
			bind:this={canvas}
			aria-label={label}
			tabindex={interactive ? 0 : undefined}
			aria-keyshortcuts={interactive
				? `+ - ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Home${resetKey ? ' R' : ''}`
				: undefined}
		></canvas>
	{/if}
</div>
