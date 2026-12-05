<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { spanReach } from '$lib/domain/module-connection';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, spanStudyDefaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { defaultSpanMode, readSpanStudy, spanModes, type SpanStudyParams } from './span-study';

	let { seed, params, tile }: { seed: number; params: SpanStudyParams; tile: boolean } = $props();
	let mode = $state<SpanStudyParams['mode']>();
	let maxSpanM = $state<number>();
	let view = $state<View>('iso');
	let settingsOpen = $state(false);
	const study = $derived(
		readSpanStudy(seed, {
			...params,
			mode: mode ?? params.mode,
			maxSpanM: maxSpanM ?? params.maxSpanM
		})
	);
	const drawables = $derived(projectBodyGeometry(study.geometry, study.bearing.foundations));
	const fit: ViewFit = $derived({
		bearing: spanStudyDefaults.spanStudyBearingRad,
		elevation: spanStudyDefaults.spanStudyElevationRad,
		fill: spanStudyDefaults.spanStudyFit,
		focus: bounds([
			...study.geometry.faces.flatMap(({ outerM }) => outerM),
			...study.bearing.foundations.flatMap(({ shape }) =>
				shape.kind === 'prism' ? shape.polygon.map(([x, y]): Vec3 => [x, y, shape.base]) : []
			)
		])
	});
	const rejection = $derived(study.geometry.spanRejections?.[0]?.reason);
	const labels = { off: 'Off', deck: 'Deck', tube: 'Tube', stair: 'Stair' };
	const group: InspectorGroup = $derived({
		id: 'span',
		label: 'Span',
		controls: [
			{
				id: 'mode',
				label: 'Span mode',
				kind: 'choice',
				default: defaultSpanMode,
				value: study.mode,
				options: spanModes.map((value) => ({ value, label: labels[value] })),
				onChange: (value) => {
					mode = spanModes.find((item) => item === value);
				}
			},
			{
				id: 'maxSpanM',
				label: 'Maximum reach',
				kind: 'number',
				unit: 'm',
				...spanReach,
				value: study.maxSpanM,
				onChange: (value: number) => {
					maxSpanM = value;
				}
			}
		]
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
		label={`Span study, seed ${seed}`}
	/>
{/snippet}

{#if tile}
	{@render model()}
{:else}
	<DemoShell heroLabel={`Span study · ${seed}`} bind:view bind:settingsOpen openSections={['span']}>
		{#snippet stage(portalTo, quickBar)}
			<div data-fullscreen={portalTo ? true : undefined}>
				{@render model()}
				{@render quickBar?.()}
			</div>
		{/snippet}
		{#snippet quick()}{/snippet}
		{#snippet sections(portalTo)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
				<p role="status">{rejection ?? ''}</p>
			</SidebarSection>
		{/snippet}
	</DemoShell>
{/if}
