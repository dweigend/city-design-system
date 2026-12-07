<script lang="ts">
	import { required } from '$lib/core/invariant';
	import { moduleStudySurfaces, projectModuleGuide } from '$lib/scene/architecture-projection';
	import type { View } from '$lib/scene/stage';
	import { defaults, frameStudyDefaults } from '../../../config/module-study';
	import { BodyStudyGraph } from './body-study-graph.svelte';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { projectStudy, readStudyGeometry } from './projection';
	import {
		readPrismCorners,
		readSegmentPoints,
		readStudyFit,
		readStudyFocusPoints,
		readStudySubject
	} from './study-camera';
	import { frameStudyRules, readFrameStudy, type FrameStudyRule } from './frame-study';
	import { readFrameStudyGroup, readRaisedConnections, readSlotOutlines } from './frame-study-view';
	import { readFrameSeats, readHouseSeed, readStudySite } from '$lib/world/architecture-studies';
	import { InspectorControls, TextInput } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';

	let { seed, rule }: { seed: number; rule: FrameStudyRule } = $props();
	let view = $state<View>('iso');
	let seedText = $state<string>();
	const activeSeed = $derived(seedText?.trim() ? readHouseSeed(seedText) : seed);
	const study = $derived(readFrameStudy(activeSeed, { rule }));
	const graph = new BodyStudyGraph(() => study);
	const activeRule = $derived(
		frameStudyRules.find((choice) => choice === graph.readChoice('rule')) ?? rule
	);
	const group = $derived(readFrameStudyGroup(activeRule, (next) => graph.setChoice('rule', next)));
	const run = $derived(graph.run ?? study.run);
	const site = $derived(
		readStudySite(
			{ ...run.site, parcels: study.site.parcels },
			study.plan,
			study.site.latticeVariant
		)
	);
	const geometry = $derived({
		...readStudyGeometry(site, run),
		growth: []
	});
	const connections = $derived(readRaisedConnections(run.connections));
	const slots = $derived(readSlotOutlines(site, run.occupancy));
	const seats = $derived(readFrameSeats(run.geometry));
	// A steeper look onto the plan, so each turn reads against its nominal slot (GRID-10).
	const fit = $derived(
		readStudySubject(
			view,
			{
				...readStudyFit(undefined),
				elevation: frameStudyDefaults.frameStudyElevationRad
			},
			[
				...readStudyFocusPoints(site, geometry),
				...readSegmentPoints(slots),
				...seats.flatMap(readPrismCorners)
			]
		)
	);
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
		return [
			...projectStudy(
				site,
				{ ...run, connections },
				{ system: 'stack', guide: false, connecting: true },
				geometry
			),
			...seats.map((part) => ({
				...part,
				...moduleStudySurfaces.foundation
			})),
			readSlotDrawable(slots)
		];
	});
</script>

{#snippet model()}
	<StageViewer
		{drawables}
		{view}
		{fit}
		display="normal"
		flushOnShow
		dragSlopPx={defaults.clickSlopPx}
		label={`Local frame ensemble, seed ${activeSeed}, ${activeRule}`}
	/>
{/snippet}

<BodyStudyShell
	heroLabel={`Local frames · ${activeSeed}`}
	bind:view
	{model}
	{graph}
	openSections={[group.id]}
>
	{#snippet sections(portalTo)}
		<SidebarSection value={group.id} label={group.label}>
			<TextInput
				name="seed"
				label="Seed"
				value={seedText ?? String(seed)}
				onInput={(value: string) => (seedText = value)}
			/>
			<InspectorControls {group} {portalTo} />
		</SidebarSection>
	{/snippet}
</BodyStudyShell>
