<script lang="ts">
	import { required } from '$lib/core/invariant';
	import { moduleStudySurfaces, projectModuleGuide } from '$lib/scene/architecture-projection';
	import type { View } from '$lib/scene/stage';
	import { defaults, frameStudyDefaults } from '../../../config/module-study';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { projectStudy, readStudyGeometry } from './projection';
	import { readStudyFit, readStudyFocus } from './study-camera';
	import { readFrameStudy, type FrameStudyRule } from './frame-study';
	import { readFrameStudyGroup, readRaisedConnections, readSlotOutlines } from './frame-study-view';
	import { readHouseSeed } from '$lib/world/architecture-studies';
	import { InspectorControls, TextInput } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';

	let { seed, rule }: { seed: number; rule: FrameStudyRule } = $props();
	let view = $state<View>('iso');
	let chosenRule = $state<FrameStudyRule>();
	let seedText = $state<string>();
	const activeRule = $derived(chosenRule ?? rule);
	const activeSeed = $derived(seedText?.trim() ? readHouseSeed(seedText) : seed);
	const study = $derived(readFrameStudy(activeSeed, { rule: activeRule }));
	const group = $derived(readFrameStudyGroup(activeRule, (next) => (chosenRule = next)));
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
			...(study.geometry.gangwayEndBearings ?? []).map((part) => ({
				...part,
				...moduleStudySurfaces.foundation
			})),
			readSlotDrawable(readSlotOutlines(site, occupancy))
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
	doc={study.doc}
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
