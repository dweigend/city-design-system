<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { bodyPierceDefaults, bodyShellRanges } from '$lib/domain/module-body';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, shellStudyDefaults } from '../../../config/module-study';
	import { BodyStudyGraph } from './body-study-graph.svelte';
	import BodyStudyShell from './BodyStudyShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import {
		pierceCores,
		pierceSelections,
		readPierceBearing,
		readPierceStudy,
		type PierceStudyParams
	} from './pierce-study';

	let { seed, params, tile }: { seed: number; params: PierceStudyParams; tile: boolean } = $props();
	let recovery = $state.raw<Readonly<{ key: string; values: Partial<PierceStudyParams> }>>();
	let view = $state<View>('iso');
	const paramsKey = $derived(JSON.stringify(params));
	const effectiveParams = $derived<PierceStudyParams>({
		...params,
		...(recovery?.key === paramsKey ? recovery.values : {})
	});
	const recover = <K extends keyof PierceStudyParams>(key: K, value: PierceStudyParams[K]) => {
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
				study: readPierceStudy(seed, effectiveParams)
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
	const recipe = $derived(
		graph.recipeResult as
			Pick<ReturnType<typeof readPierceStudy>, 'core' | 'choices' | 'guests'> | undefined
	);
	const bodyGeometry = $derived(run?.geometry);
	const drawables = $derived(
		bodyGeometry && run ? projectBodyGeometry(bodyGeometry, run.foundations) : []
	);
	const fit: ViewFit | undefined = $derived(
		bodyGeometry && {
			bearing: readPierceBearing(bodyGeometry),
			elevation: shellStudyDefaults.shellStudyElevationRad,
			fill: shellStudyDefaults.shellStudyFit,
			focus: bounds(bodyGeometry.faces.flatMap(({ outerM }): Vec3[] => [...outerM]))
		}
	);
	const pierced = $derived(bodyGeometry?.pierces?.length ?? 0);
	const range = bodyPierceDefaults.protrusion;
	const group: InspectorGroup = $derived({
		id: 'pierce',
		label: 'Pierce',
		controls: [
			{
				id: 'core',
				label: 'Core',
				kind: 'choice',
				default: pierceCores[0],
				options: pierceCores.map((value) => ({ value, label: value })),
				value: String(
					graph.readChoice('core') ?? effectiveParams.core ?? study?.core ?? pierceCores[0]
				),
				onChange: (value) => {
					const next = pierceCores.find((entry) => entry === value);
					if (next && !graph.setChoice('core', next)) recover('core', next);
				}
			},
			{
				id: 'selection',
				label: 'Pierce selection',
				description:
					'Rule: one seeded draw per eligible guest. Marked: the named guests. Off: every guest stays inside.',
				kind: 'choice',
				default: pierceSelections[0],
				options: pierceSelections.map((value) => ({ value, label: value })),
				value: String(
					graph.readChoice('selection') ??
						effectiveParams.selection ??
						study?.selection ??
						pierceSelections[0]
				),
				onChange: (value) => {
					const next = pierceSelections.find((entry) => entry === value);
					if (next && !graph.setChoice('selection', next)) recover('selection', next);
				}
			},
			{
				id: 'protrusion',
				label: 'Protrusion',
				description: 'Share of each piercing guest outside the shell; the drawn share when unset.',
				kind: 'number',
				unit: 'ratio',
				...range,
				value: Number(
					graph.readChoice('protrusion') ?? effectiveParams.protrusion ?? range.default
				),
				onChange: (value: number) => {
					if (!graph.setChoice('protrusion', value)) recover('protrusion', value);
				}
			},
			{
				id: 'facets',
				label: 'Facet count',
				kind: 'choice',
				default: defaults.pierceStudyFacets[0],
				options: defaults.pierceStudyFacets.map((value) => ({ value, label: String(value) })),
				value: Number(
					graph.readChoice('facets') ??
						effectiveParams.facets ??
						study?.choices.facets ??
						bodyShellRanges.facets.default
				),
				onChange: (value) => {
					const next = defaults.pierceStudyFacets.find((entry) => entry === value);
					if (next !== undefined && !graph.setChoice('facets', next)) recover('facets', next);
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
			label={`Pierce study, seed ${seed}`}
		/>
	{/if}
{/snippet}

{#if tile}
	{@render model()}
	{#if !run && result.error}<p role="alert">{result.error}</p>{/if}
{:else}
	<BodyStudyShell
		heroLabel={`Pierce study · ${seed}`}
		bind:view
		{model}
		{graph}
		openSections={['pierce']}
	>
		{#snippet sections(portalTo)}
			<SidebarSection value={group.id} label={group.label}>
				<InspectorControls {group} {portalTo} />
				<p role="status">
					{graph.diagnostics[0]?.message ??
						(!run ? result.error : undefined) ??
						(recipe
							? `${recipe.core} core · ${recipe.choices.facets} facets · ${pierced} of ${recipe.guests.length} guests pierce`
							: '')}
				</p>
			</SidebarSection>
		{/snippet}
	</BodyStudyShell>
{/if}
