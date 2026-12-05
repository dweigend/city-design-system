<script lang="ts">
	import { bounds, type Vec3 } from '$lib/core/geometry';
	import { bodyPierceDefaults, bodyShellRanges } from '$lib/domain/module-body';
	import { projectBodyGeometry } from '$lib/scene/architecture-projection';
	import type { View, ViewFit } from '$lib/scene/stage';
	import { InspectorControls, type InspectorGroup } from '$lib/ui/inspector';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { defaults, shellStudyDefaults } from '../../../config/module-study';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import StageViewer from '../../StageViewer.svelte';
	import {
		pierceCores,
		pierceSelections,
		readPierceStudy,
		type PierceCore,
		type PierceSelection,
		type PierceStudyParams
	} from './pierce-study';

	let { seed, params, tile }: { seed: number; params: PierceStudyParams; tile: boolean } = $props();
	let core = $state<PierceCore>();
	let selection = $state<PierceSelection>();
	let protrusion = $state<number>();
	let facets = $state<number>();
	let view = $state<View>('iso');
	let settingsOpen = $state(false);
	const result = $derived.by(() => {
		try {
			return {
				study: readPierceStudy(seed, {
					...params,
					core: core ?? params.core,
					selection: selection ?? params.selection,
					protrusion: protrusion ?? params.protrusion,
					facets: facets ?? params.facets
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
	const pierced = $derived(study?.guests.filter((guest) => guest.pierces).length ?? 0);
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
				value: study?.core ?? pierceCores[0],
				onChange: (value) => {
					core = pierceCores.find((entry) => entry === value);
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
				value: study?.selection ?? pierceSelections[0],
				onChange: (value) => {
					selection = pierceSelections.find((entry) => entry === value);
				}
			},
			{
				id: 'protrusion',
				label: 'Protrusion',
				description: 'Share of each piercing guest outside the shell; the drawn share when unset.',
				kind: 'number',
				unit: 'ratio',
				...range,
				value: protrusion ?? params.protrusion ?? range.default,
				onChange: (value: number) => {
					protrusion = value;
				}
			},
			{
				id: 'facets',
				label: 'Facet count',
				kind: 'choice',
				default: defaults.pierceStudyFacets[0],
				options: defaults.pierceStudyFacets.map((value) => ({ value, label: String(value) })),
				value: study?.choices.facets ?? bodyShellRanges.facets.default,
				onChange: (value) => {
					facets = defaults.pierceStudyFacets.find((entry) => entry === value);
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
	{#if result.error}<p role="alert">{result.error}</p>{/if}
{:else}
	<DemoShell
		heroLabel={`Pierce study · ${seed}`}
		bind:view
		bind:settingsOpen
		openSections={['pierce']}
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
						(study
							? `${study.core} core · ${study.choices.facets} facets · ${pierced} of ${study.guests.length} guests pierce`
							: '')}
				</p>
			</SidebarSection>
		{/snippet}
	</DemoShell>
{/if}
