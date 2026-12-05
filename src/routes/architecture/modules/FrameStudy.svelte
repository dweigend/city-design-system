<script lang="ts">
	import { required } from '$lib/core/invariant';
	import { moduleStudySurfaces, projectModuleGuide } from '$lib/scene/architecture-projection';
	import type { View } from '$lib/scene/stage';
	import { defaults, frameStudyDefaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { projectStudy, readStudyGeometry } from './projection';
	import { readStudyFit, readStudyFocus } from './study-camera';
	import { readFrameStudy, type FrameStudyRule } from './frame-study';
	import { readEndBearings, readRaisedConnections, readSlotOutlines } from './frame-study-view';

	let { seed, rule }: { seed: number; rule: FrameStudyRule } = $props();
	let view = $state<View>('iso');
	const study = $derived(readFrameStudy(seed, { rule }));
	const geometry = $derived({
		...readStudyGeometry(study.site, study.occupancy, study.bodies, study.bearing.foundations),
		growth: []
	});
	const connections = $derived(readRaisedConnections(study.connections));
	// A steeper look onto the plan, so each turn reads against its nominal slot (GRID-10).
	const fit = $derived({
		...readStudyFit(readStudyFocus(study.site, geometry)),
		elevation: frameStudyDefaults.frameStudyElevationRad
	});
	/** The nominal slots in the guide's colour, strong enough to read each turn against. */
	function readSlotDrawable(segments: readonly number[]) {
		const guide = projectModuleGuide(segments);
		return {
			...guide,
			id: 'frame-study-slots',
			stroke: {
				...required(guide.stroke, 'guide stroke'),
				width: frameStudyDefaults.frameStudySlotStrokePx,
				opacity: frameStudyDefaults.frameStudySlotOpacity
			}
		};
	}
	const drawables = $derived.by(() => {
		const { site, occupancy, bearing, gravity } = study;
		return [
			...projectStudy(
				site,
				{ occupancy, placed: [], counter: 1 },
				{ system: 'stack', suggestions: true, guide: false, connecting: true },
				{ ...bearing, connections, gravity },
				geometry
			),
			...readEndBearings(connections).map((part) => ({
				...part,
				...moduleStudySurfaces.foundation
			})),
			readSlotDrawable(readSlotOutlines(site, occupancy))
		];
	});
</script>

<DemoShell heroLabel={`Local frames · ${seed}`} bind:view>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			{fit}
			display="normal"
			flushOnShow
			dragSlopPx={defaults.clickSlopPx}
			label={`Local frame ensemble, seed ${seed}, ${rule}`}
		/>
	{/snippet}
</DemoShell>
