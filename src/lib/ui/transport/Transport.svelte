<script lang="ts">
	import { defaults } from '../../../config/transport';
	import { IconButton } from '../icon-button';
	import { Slider } from '../slider';
	import { readLastPosition, readPosition, readPositionTime } from './positions';

	/** One track drawn across the timeline: its values in order from the start of the loop to its
	 * end, and the color token that fills it. */
	type Lane = { id: string; label: string; values: readonly number[]; tone?: `--${string}` };

	interface Props {
		/** Name the timeline, for example "District loop". */
		label: string;
		/** Whether the timeline is playing; the button offers the opposite. */
		playing: boolean;
		/** Shown time in seconds. */
		timeS: number;
		/** Length of the timeline in seconds. */
		durationS: number;
		/** Seconds between scrub positions. Defaults to the shared transport step. */
		stepS?: number;
		/** Accessible name of the scrubber when the timeline uses domain labels. */
		scrubLabel?: string;
		/** Optional domain label for the shown time. */
		formatTime?: (timeS: number) => string;
		/** Disables play when the scene cannot advance. Scrubbing remains available. */
		disabled?: boolean;
		/** Tracks to draw under the scrubber, top to bottom. */
		lanes?: readonly Lane[];
		/** A short status line, for example why the timeline rests. */
		note?: string;
		/** Called when the reader asks to play. */
		onPlay: () => void;
		/** Called when the reader asks to pause. */
		onPause: () => void;
		/** Called with a time in seconds while the reader scrubs. */
		onSeek: (timeS: number) => void;
	}

	let {
		label,
		playing,
		timeS,
		durationS,
		stepS = defaults.transportStepS,
		scrubLabel = 'Seconds',
		formatTime,
		disabled = false,
		lanes = [],
		note,
		onPlay,
		onPause,
		onSeek
	}: Props = $props();

	const start = /* Exact arithmetic: a timeline starts at zero. */ 0;
	const stride = /* Exact arithmetic: scrub positions are whole indices. */ 1;
	const { transportLaneWidth: width, transportLaneHeight: height } = defaults;
	const seconds = new Intl.NumberFormat('en', {
		minimumFractionDigits: defaults.transportTimeFractionDigits,
		maximumFractionDigits: defaults.transportTimeFractionDigits
	});
	// The slider moves over whole positions, the last of which is the duration itself; the cursor
	// follows the exact time.
	const last = $derived(readLastPosition(durationS, stepS));
	const shown = $derived(readPosition(timeS, durationS, stepS));
	const shownTime = $derived(readPositionTime(shown, durationS, stepS));
	const shownText = $derived(formatTime?.(shownTime) ?? `${seconds.format(shownTime)} s`);
	const cursor = $derived((timeS / durationS) * width);

	/** Forwards a scrub by the reader. A slider that only re-reads the shown position stays
	 * silent, so playback is never pulled back onto a step. */
	function seek(next: number) {
		if (next !== shown) onSeek(readPositionTime(next, durationS, stepS));
	}

	/** The lane as a filled profile standing on the baseline, scaled to its own value range. */
	function profile(values: readonly number[]) {
		const low = Math.min(...values);
		const range = Math.max(...values) - low || 1;
		const rise = height - defaults.transportLaneFloor;
		const step = width / Math.max(1, values.length - 1);
		const top = values.map(
			(value, index) =>
				`${index * step},${height - defaults.transportLaneFloor - ((value - low) / range) * rise}`
		);
		return [`${start},${height}`, ...top, `${width},${height}`].join(' ');
	}
</script>

<div class="transport" role="group" aria-label={label}>
	<div class="transport-action">
		<IconButton
			label={playing ? 'Pause' : 'Play'}
			icon={playing ? 'pause' : 'play'}
			{disabled}
			onclick={playing ? onPause : onPlay}
		/>
	</div>
	<Slider
		label={scrubLabel}
		min={start}
		max={last}
		step={stride}
		valueText={shownText}
		bind:value={() => shown, seek}
	/>
	{#each lanes as lane (lane.id)}
		<span class="transport-lane-label label">{lane.label}</span>
		<svg
			class="transport-lane"
			viewBox="{start} {start} {width} {height}"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<polygon points={profile(lane.values)} fill="var({lane.tone ?? '--ink-3'})" />
			<line class="transport-cursor" x1={cursor} x2={cursor} y1={start} y2={height} />
		</svg>
	{/each}
	{#if note}
		<p class="transport-note small" role="status">{note}</p>
	{/if}
</div>
