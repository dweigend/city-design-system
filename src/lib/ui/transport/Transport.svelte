<script lang="ts">
	import { defaults } from '../../../config/transport';
	import { IconButton } from '../icon-button';
	import { Slider } from '../slider';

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
		lanes = [],
		note,
		onPlay,
		onPause,
		onSeek
	}: Props = $props();

	const start = /* Exact arithmetic: a timeline starts at zero. */ 0;
	const { transportLaneWidth: width, transportLaneHeight: height } = defaults;
	// The slider shows whole steps; the cursor follows the exact time.
	const shownS = $derived(Math.round(timeS / defaults.transportStepS) * defaults.transportStepS);
	const cursor = $derived((timeS / durationS) * width);

	/** Forwards a scrub by the reader. A slider that only re-snaps the shown time stays silent,
	 * so playback is never pulled back onto a step. */
	function seek(next: number) {
		if (Math.abs(next - shownS) >= defaults.transportStepS / 2) onSeek(next);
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
			onclick={playing ? onPause : onPlay}
		/>
	</div>
	<Slider
		label="Seconds"
		min={start}
		max={durationS}
		step={defaults.transportStepS}
		bind:value={() => shownS, seek}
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
