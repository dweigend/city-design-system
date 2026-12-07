<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import type { Vec3 } from '../../../lib/core/geometry';
	import type { Drawable } from '../../../lib/scene/surface';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { resolveParams } from '../../../lib/core/params';
	import { latticeVariants, type LatticeVariant } from '../../../lib/domain/city-volume';
	import {
		portalExample,
		runGravity,
		buildTiedTrussExample,
		memberSections
	} from '../../../lib/domain/structure';
	import { cityCameraBearingRad } from '../../../lib/scene/city-volume-projection';
	import { projectFocus, type View } from '../../../lib/scene/stage';
	import StageViewer from '../../StageViewer.svelte';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import { SidebarSection } from '$lib/ui/sidebar';
	import {
		projectStructure,
		structureFocusPreset,
		structureProjectionDefaults
	} from '../../../lib/scene/structure-projection';
	import { Select } from '../../../lib/ui/select';
	import { Slider } from '../../../lib/ui/slider';
	import { cityStructureSettings, structureLoadParams } from '../../../lib/world/city-structure';
	import type { StudyContext } from './study-messages';
	import { createStudyClient, type StudyStatus } from './study-client';

	const percent = new Intl.NumberFormat('en', { style: 'percent' });
	const overloadLabels = [
		'>100%',
		...structureProjectionDefaults.utilizationOverloadRatios.map(
			(ratio) => `${percent.format(ratio)}+`
		)
	];

	const scenes = [
		{ value: 'quarter', label: 'Town quarter', display: 'all' },
		{ value: 'portal', label: 'Three-bay portal', display: 'utilization' },
		{ value: 'truss', label: 'Tied truss', display: 'axial' },
		{ value: 'town', label: 'Whole town', display: 'primary' }
	] as const;
	const displays = structureFocusPreset.choices.map((value) => ({
		value,
		label: structureFocusPreset.readFocusChoice(value).label
	}));
	const names: Record<LatticeVariant, string> = {
		box: 'Box',
		braced: 'Braced',
		centered: 'Body-centered',
		tetrahedral: 'Tetrahedral',
		antiprism: 'Antiprism',
		diagrid: 'Diagrid',
		tree: 'Tree'
	};
	const latticeModels = latticeVariants;
	const lattices = latticeModels.map((value) => ({ value, label: names[value] }));
	const loadField = structureLoadParams.intensity;
	const format = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
	const portal = portalExample();
	const truss = buildTiedTrussExample();
	// Keep the flanges legible when the viewport covers a town quarter.
	const sectionContrast = memberSections.heavy.widthM / memberSections.light.widthM;
	const quarterSupports = {
		supportWidthM: structureProjectionDefaults.supportWidthM * sectionContrast,
		supportHeightM: structureProjectionDefaults.supportHeightM * sectionContrast
	};
	const trussTensionMembers = new Set([truss.tieId]);

	const location = $derived(page.shallow?.url ?? page.url);
	const selectedScene = $derived(
		scenes.find(({ value }) => value === location.searchParams.get('scene')) ?? scenes[0]
	);
	const scene = $derived(selectedScene.value);
	const mode = $derived(
		displays.find(({ value }) => value === location.searchParams.get('show'))?.value ??
			selectedScene.display
	);
	const display = $derived(structureFocusPreset.readFocusChoice(mode));
	const standalone = $derived(scene === 'portal' || scene === 'truss');
	const lattice = $derived(
		latticeModels.find((value) => value === location.searchParams.get('lattice')) ?? 'braced'
	);
	const intensity = $derived.by(() => {
		const value = Number(location.searchParams.get('load') ?? loadField.default);
		return resolveParams(structureLoadParams, {
			intensity: Number.isFinite(value) ? value : loadField.default
		}).intensity;
	});
	let dragIntensity = $derived(intensity);
	let view = $state<View>('iso');

	function selectOption(field: string, value: string) {
		const params = new SvelteURLSearchParams(location.search);
		params.set(field, value);
		if (field === 'scene') params.delete('show');
		void goto(resolve(`/architecture/structure?${params}`), {
			state: page.state,
			shallow: true,
			replace: true,
			reset: false
		});
	}

	let client = $state.raw<ReturnType<typeof createStudyClient>>();
	let context = $state.raw<StudyContext>();
	let stock = $state.raw<readonly Drawable[]>([]);
	let loadState = $state.raw<StudyStatus & { key: string }>();
	const studyKey = $derived(`${scene}/${lattice}`);

	onMount(() => {
		const study = createStudyClient(
			(value) => (context = value),
			(value) => (stock = value)
		);
		client = study;
		return () => study.dispose();
	});

	$effect(() => {
		if (!client || standalone) return;
		const key = studyKey;
		return client.request(lattice, scene === 'town', (state) => {
			loadState = { ...state, key };
		});
	});

	const toLocal = $derived.by(() => {
		if (!context) return undefined;
		const {
			translation: [east, north, elevation],
			radians
		} = context;
		const cos = Math.cos(radians);
		const sin = Math.sin(radians);
		return ([x, y, z]: Vec3): Vec3 => [
			east + x * cos - y * sin,
			north + x * sin + y * cos,
			elevation + z
		];
	});
	const current = $derived(loadState?.key === studyKey ? loadState : undefined);
	const structure = $derived(
		scene === 'truss'
			? truss
			: scene === 'portal'
				? portal
				: current?.kind === 'ready'
					? current.result
					: undefined
	);
	const graph = $derived(structure?.graph);
	const loads = $derived(
		structure?.loads.map((load) => ({ ...load, forceKN: (load.forceKN * intensity) / 100 })) ?? []
	);
	const analysis = $derived(
		scene === 'truss' ? truss.analyze(loads) : graph ? runGravity(graph, loads) : undefined
	);
	const tieKN = $derived(analysis?.members.find(({ id }) => id === truss.tieId)?.axialKN);
	const rafterKN = $derived(analysis?.members.find(({ id }) => id === 'west-rafter')?.axialKN);
	const drawables = $derived([
		...(standalone ? [] : (context?.drawables ?? [])),
		...(scene === 'town' ? stock : []),
		...(graph
			? projectStructure(graph, {
					view: mode,
					// The projector reads analysis only for analysis views or reaction arrows.
					get analysis() {
						return analysis;
					},
					arrows: standalone ? loads : undefined,
					tensionMembers: scene === 'truss' ? trussTensionMembers : undefined,
					markerSizing: scene === 'quarter' ? quarterSupports : undefined,
					supportPlacement: standalone ? 'below-joint' : 'above-ground',
					supports: scene !== 'town' || mode !== 'primary',
					toLocal: standalone ? undefined : toLocal
				})
			: [])
	]);
	const fit = $derived(
		standalone
			? { fill: structureProjectionDefaults.portalFrameFill }
			: {
					fill: structureProjectionDefaults.townFrameFill,
					bearing: cityCameraBearingRad,
					subject:
						graph && toLocal
							? projectFocus(
									view,
									{ bearing: cityCameraBearingRad },
									graph.joints.map(({ position }) => toLocal(position))
								)
							: undefined
				}
	);
</script>

<svelte:head>
	<title>Structural members · City Design System</title>
</svelte:head>

<ChapterHeader title="Structural members" />

<DemoShell heroLabel="Structural member study" bind:view openSections={['structure']}>
	{#snippet stage()}
		<StageViewer
			{drawables}
			{view}
			display="normal"
			{fit}
			interactive
			landscape
			label={`${selectedScene.label}. ${display.label}.`}
		/>
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="structure" label="Frame and load">
			<Select
				label="Frame"
				{portalTo}
				items={scenes}
				bind:value={() => scene, (value: string) => selectOption('scene', value)}
			/>
			{#if !standalone}
				<Select
					label="Lattice model"
					{portalTo}
					items={lattices}
					bind:value={() => lattice, (value: string) => selectOption('lattice', value)}
				/>
			{/if}
			<Select
				label="Display"
				{portalTo}
				items={displays}
				bind:value={() => mode, (value: string) => selectOption('show', value)}
			/>
			{#if !standalone && current?.kind === 'error'}
				<p class="small" role="status">Could not build {selectedScene.label}. {current.message}</p>
			{:else if !standalone && current?.kind !== 'ready'}
				<p class="small" role="status">Building {selectedScene.label}…</p>
			{/if}
			<Slider
				label={loadField.label}
				min={loadField.min}
				max={loadField.max}
				step={loadField.step}
				bind:value={dragIntensity}
				onCommit={(value: number) => selectOption('load', String(value))}
			/>
		</SidebarSection>
	{/snippet}
</DemoShell>

<div class="chapter-notes stack">
	<a class="small" href={resolve('/architecture')}>Architecture</a>
	{#if display.analysis === 'utilization'}
		<figure class="scale-legend structure-legend">
			<figcaption class="small">Nominal axial utilization</figcaption>
			<div class="structure-scale small">
				<div><span class="scale-ramp" aria-hidden="true"></span><span>0–100%</span></div>
				{#each overloadLabels as label (label)}
					<div><span class="scale-ramp" aria-hidden="true"></span><span>{label}</span></div>
				{/each}
			</div>
		</figure>
	{:else if display.analysis === 'axial'}
		<figure class="scale-legend structure-legend">
			<figcaption class="small">Axial force (kN)</figcaption>
			<div class="cluster small">
				<div>
					<div data-color-band aria-hidden="true"><span data-tone="ana-druck"></span></div>
					<span>Compression (−)</span>
				</div>
				<div>
					<div data-color-band aria-hidden="true"><span data-tone="ana-zug"></span></div>
					<span>Tension (+)</span>
				</div>
				<div>
					<div data-color-band aria-hidden="true"><span data-tone="ink-3"></span></div>
					<span>No estimate</span>
				</div>
			</div>
		</figure>
	{/if}

	{#if analysis?.status === 'unrouted'}
		<p class="small" role="status">
			{format.format(analysis.unreactedKN)}&nbsp;kN at {analysis.unsupported.length} joints have no gravity
			route.
		</p>
	{/if}
	{#if analysis && !analysis.balanced}
		<p class="small" role="status">
			Balance error: {format.format(analysis.balanceErrorKN)}&nbsp;kN.
		</p>
	{/if}
	<p class="small">
		{#if standalone}Down arrows show applied loads. Up arrows show support reactions.{/if}
		{#if scene === 'truss'}
			A central point load acts on a pin-jointed truss with a pin and a roller. The diagonal rafters
			carry
			{format.format(rafterKN ?? 0)}&nbsp;kN each in compression. The horizontal tie carries
			{format.format(tieKN ?? 0)}&nbsp;kN in tension.
		{:else}
			{#if !standalone}
				Nominal load is {cityStructureSettings.tributaryWeightKNM3.value}&nbsp;kN/m³ of occupied
				house storey volume.
			{/if}
			Gravity routes downward to supports, splitting by section area. Axial estimates represent compression.
			The model omits horizontal equilibrium, stiffness, buckling and bending.
		{/if}
	</p>
</div>
