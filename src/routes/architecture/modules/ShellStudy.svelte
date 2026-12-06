<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { bodyFrameRanges, bodyShellRanges } from '$lib/domain/module-body';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, shellStudyDefaults } from '../../../config/module-study';
	import { BodyStudyGraph } from './body-study-graph.svelte';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import { readShellStudy, type ShellStudyParams } from './shell-study';

	let { seed, params, tile }: { seed: number; params: ShellStudyParams; tile: boolean } = $props();
	let recovery = $state.raw<Readonly<{ key: string; values: Partial<ShellStudyParams> }>>();
	let view = $state<View>('iso');
	const paramsKey = $derived(JSON.stringify(params));
	const effectiveParams = $derived<ShellStudyParams>({
		...params,
		...(recovery?.key === paramsKey ? recovery.values : {})
	});
	const recover = <K extends keyof ShellStudyParams>(key: K, value: ShellStudyParams[K]) => {
		recovery = {
			key: paramsKey,
			values: { ...(recovery?.key === paramsKey ? recovery.values : {}), [key]: value }
		};
	};
	$effect(() => {
		if (recovery && recovery.key !== paramsKey) recovery = undefined;
	});
	const result = $derived.by(() => {
		try {
			return {
				study: readShellStudy(seed, effectiveParams)
			};
		} catch (error) {
			return { error: error instanceof Error ? error.message : String(error) };
		}
	});
	const study = $derived(result.study);
	const graph = new BodyStudyGraph(
		() => study,
		undefined,
		() => seed,
		() => JSON.stringify(effectiveParams)
	);
	const run = $derived(graph.run);
	const bodyGeometry = $derived(run?.geometry);
	const drawables = $derived(
		bodyGeometry && run ? projectBodyGeometry(bodyGeometry, run.foundations) : []
	);
	const fit: ViewFit | undefined = $derived(
		bodyGeometry && {
			bearing: shellStudyDefaults.shellStudyBearingRad,
			elevation: shellStudyDefaults.shellStudyElevationRad,
			fill: shellStudyDefaults.shellStudyFit,
			focus: bounds(bodyGeometry.faces.flatMap(({ outerM }): Vec3[] => [...outerM]))
		}
	);
	const recipe = $derived(
		graph.recipeResult as Pick<ReturnType<typeof readShellStudy>, 'choices'> | undefined
	);
	const choices = $derived(recipe?.choices);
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
				value: Number(
					graph.readChoice('offsetM') ?? choices?.offsetM ?? bodyShellRanges.offsetM.default
				),
				onChange: (value: number) => {
					if (!graph.setChoice('offsetM', value)) recover('offsetM', value);
				}
			},
			{
				id: 'facets',
				label: 'Facet count',
				kind: 'number',
				...bodyShellRanges.facets,
				value: Number(
					graph.readChoice('facets') ?? choices?.facets ?? bodyShellRanges.facets.default
				),
				onChange: (value: number) => {
					if (!graph.setChoice('facets', value)) recover('facets', value);
				}
			},
			{
				id: 'yawDeg',
				label: 'Shell yaw',
				kind: 'number',
				unit: '°',
				...bodyFrameRanges.yawDeg,
				value: Number(
					graph.readChoice('yawDeg') ?? choices?.yawDeg ?? bodyFrameRanges.yawDeg.default
				),
				onChange: (value: number) => {
					if (!graph.setChoice('yawDeg', value)) recover('yawDeg', value);
				}
			},
			{
				id: 'rimM',
				label: 'Rim above core',
				kind: 'number',
				unit: 'm',
				...bodyShellRanges.rimM,
				value: Number(graph.readChoice('rimM') ?? choices?.rimM ?? bodyShellRanges.rimM.default),
				onChange: (value: number) => {
					if (!graph.setChoice('rimM', value)) recover('rimM', value);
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
	{#if !run && result.error}<p role="alert">{result.error}</p>{/if}
{:else}
	<BodyStudyShell
		heroLabel={`Shell study · ${seed}`}
		bind:view
		{model}
		{graph}
		openSections={['shell']}
	>
		{#snippet sections(portalTo)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
				<p role="status">
					{graph.diagnostics[0]?.message ??
						(!run ? result.error : undefined) ??
						(choices
							? `${choices.core} core · ${choices.wings.length} wings · ${choices.facets} facets`
							: '')}
				</p>
			</SidebarSection>
		{/snippet}
	</BodyStudyShell>
{/if}
