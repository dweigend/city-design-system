<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { bodyFrameRanges, bodyShellRanges } from '$lib/domain/module-body';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, shellStudyDefaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { readShellStudy, type ShellStudyParams } from './shell-study';

	let { seed, params, tile }: { seed: number; params: ShellStudyParams; tile: boolean } = $props();
	let offsetM = $state<number>();
	let facets = $state<number>();
	let rimM = $state<number>();
	let yawDeg = $state<number>();
	let view = $state<View>('iso');
	let settingsOpen = $state(false);
	const result = $derived.by(() => {
		try {
			return {
				study: readShellStudy(seed, {
					...params,
					offsetM: offsetM ?? params.offsetM,
					facets: facets ?? params.facets,
					rimM: rimM ?? params.rimM,
					yawDeg: yawDeg ?? params.yawDeg
				})
			};
		} catch (error) {
			return { error: error instanceof Error ? error.message : String(error) };
		}
	});
	const study = $derived(result.study);
	const drawables = $derived(
		study ? projectBodyGeometry(study.geometry, study.bearing.foundations) : []
	);
	const fit: ViewFit | undefined = $derived(
		study && {
			bearing: shellStudyDefaults.shellStudyBearingRad,
			elevation: shellStudyDefaults.shellStudyElevationRad,
			fill: shellStudyDefaults.shellStudyFit,
			focus: bounds(study.geometry.faces.flatMap(({ outerM }): Vec3[] => [...outerM]))
		}
	);
	const choices = $derived(study?.choices);
	const group: InspectorGroup = $derived({
		id: 'shell',
		label: 'Shell',
		controls: [
			{
				id: 'offsetM',
				label: 'Shell offset',
				kind: 'number',
				unit: 'm',
				...bodyShellRanges.offsetM,
				value: choices?.offsetM ?? bodyShellRanges.offsetM.default,
				onChange: (value: number) => {
					offsetM = value;
				}
			},
			{
				id: 'facets',
				label: 'Facet count',
				kind: 'number',
				...bodyShellRanges.facets,
				value: choices?.facets ?? bodyShellRanges.facets.default,
				onChange: (value: number) => {
					facets = value;
				}
			},
			{
				id: 'yawDeg',
				label: 'Shell yaw',
				kind: 'number',
				unit: '°',
				...bodyFrameRanges.yawDeg,
				value: choices?.yawDeg ?? bodyFrameRanges.yawDeg.default,
				onChange: (value: number) => {
					yawDeg = value;
				}
			},
			{
				id: 'rimM',
				label: 'Rim above core',
				kind: 'number',
				unit: 'm',
				...bodyShellRanges.rimM,
				value: choices?.rimM ?? bodyShellRanges.rimM.default,
				onChange: (value: number) => {
					rimM = value;
				}
			}
		]
	});
</script>

{#snippet model()}
	{#if fit}
		<StageViewer
			{drawables}
			{view}
			{fit}
			display="normal"
			flushOnShow
			dragSlopPx={defaults.clickSlopPx}
			label={`Shell study, seed ${seed}`}
		/>
	{/if}
{/snippet}

{#if tile}
	{@render model()}
	{#if result.error}<p role="alert">{result.error}</p>{/if}
{:else}
	<DemoShell
		heroLabel={`Shell study · ${seed}`}
		bind:view
		bind:settingsOpen
		openSections={['shell']}
	>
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
				<p role="status">
					{result.error ??
						(choices
							? `${choices.core} core · ${choices.wings.length} wings · ${choices.facets} facets`
							: '')}
				</p>
			</SidebarSection>
		{/snippet}
	</DemoShell>
{/if}
