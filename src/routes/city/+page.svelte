<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { resolveParams } from '../../lib/core/params';
	import { Random } from '../../lib/core/random';
	import {
		cityVolumeParams,
		createCityLattice,
		createCityTaper,
		readCityColumns,
		type LatticeVariant
	} from '../../lib/domain/city-volume';
	import {
		cityFocusPreset,
		cityHeightScaleStoreys,
		type FocusChoice,
		cityPresentation,
		projectCityDistricts,
		projectCityTerrain,
		projectCityLattice
	} from '../../lib/scene/city-volume-projection';
	import type { View } from '../../lib/scene/stage';
	import {
		createCitySlider,
		readCityFit,
		readCityPlanDrawables,
		readCityStep,
		readCityStepDrawables,
		readCityStepFocus,
		readCitySubject,
		readCitySubjectPoints
	} from './city';
	import { valleyParams } from '../../lib/domain/valley';
	import type { Drawable } from '../../lib/scene/surface';
	import { Button } from '../../lib/ui/button';
	import { ScaleLegend } from '../../lib/ui/scale-legend';
	import { Select } from '../../lib/ui/select';
	import { Slider } from '../../lib/ui/slider';
	import { ToggleGroup } from '../../lib/ui/toggle-group';
	import {
		cityLatticesByPlan,
		cityPlanVariants,
		type CityPlanVariant,
		citySiteParams,
		cityParcelBudget,
		cityscapeRecipe,
		createCitySite,
		readCityscapeDistricts,
		readCityGrid,
		readCityParcels,
		riverCityRecipe,
		readCitySeed
	} from '../../lib/world/city-site';
	import TerrainControls from '../TerrainControls.svelte';
	import ChapterExplainers from '../_explainers/ChapterExplainers.svelte';
	import ChapterHeader from '../ChapterHeader.svelte';
	import StageViewer from '../StageViewer.svelte';
	import DemoShell from '../_inspector/DemoShell.svelte';
	import { SidebarSection } from '$lib/ui/sidebar';
	import { chapterAt } from '../chapters';
	import { explainers } from './explainers';
	import { readCityStock, type CityStockDetail } from './stock';

	const chapter = chapterAt('/city');
	const { choices: focusChoices } = cityFocusPreset;
	const profiles = [
		{ value: 'auto', label: 'Auto' },
		{ value: 'true', label: 'True scale' }
	];
	const gridLabels: Record<CityPlanVariant, string> = {
		organic: 'Organic',
		square: 'Square',
		hex: 'Hexagon',
		triangle: 'Triangle',
		bands: 'Axes',
		contour: 'Contour',
		voronoi: 'Voronoi'
	};
	const latticeLabels: Record<LatticeVariant, string> = {
		box: 'Box',
		braced: 'Braced',
		centered: 'Body-centered',
		tetrahedral: 'Tetrahedral',
		antiprism: 'Antiprism',
		diagrid: 'Diagrid',
		tree: 'Tree'
	};
	const grids = cityPlanVariants.map((value) => ({ value, label: gridLabels[value] }));
	const steps = [
		{ value: '01', label: 'Plan' },
		{ value: '02', label: 'Districts' },
		{ value: '03', label: 'Buildings' },
		{ value: '04', label: 'Lattice' }
	];
	const parcelParam = cityParcelBudget;
	const { storeys: storeyParam, complexity: complexityParam, taper: taperParam } = cityVolumeParams;

	function valueFromQuery(key: string) {
		const raw = page.url.searchParams.get(key);
		if (raw === null || raw.trim() === '') return undefined;
		const value = Number(raw);
		return Number.isFinite(value) ? value : undefined;
	}

	function choice<T extends string>(key: string, choices: readonly T[]) {
		return choices.find((choice) => choice === page.url.searchParams.get(key)) ?? choices[0];
	}

	let gridVariant = $derived(choice('grid', cityPlanVariants));
	const compatible = $derived(cityLatticesByPlan[gridVariant]);
	const frames = $derived(compatible.map((value) => ({ value, label: latticeLabels[value] })));
	let selectedLattice = $derived(choice('lattice', cityLatticesByPlan.organic));
	const latticeVariant = $derived(
		compatible.includes(selectedLattice) ? selectedLattice : compatible[0]
	);
	let profile = $derived(choice('profile', ['auto', 'true']));
	let focus = $derived<FocusChoice | undefined>(
		focusChoices.find((value) => value === page.url.searchParams.get('focus'))
	);
	let step = $derived(readCityStep(page.url.searchParams.get('step')));
	let view = $derived<View>(page.url.searchParams.get('view') === 'plan' ? 'plan' : 'iso');
	const parcelLimit = $derived(createCitySlider(parcelParam, valueFromQuery('parcels')));
	const oldHeight = $derived(valueFromQuery('height'));
	const storeys = $derived(
		createCitySlider(
			storeyParam,
			valueFromQuery('storeys') ??
				(oldHeight === undefined
					? undefined
					: oldHeight / (riverCityRecipe.levelHeightM / riverCityRecipe.storeysPerLevel))
		)
	);
	const complexity = $derived(createCitySlider(complexityParam, valueFromQuery('complexity')));
	const parcelDraft = $derived(parcelLimit.draft);
	const storeyDraft = $derived(storeys.draft);
	const complexityDraft = $derived(complexity.draft);
	const seed = $derived(readCitySeed((page.shallow?.url ?? page.url).searchParams.get('seed')));
	let taper = $derived(
		resolveParams({ taper: taperParam }, { taper: valueFromQuery('taper') ?? taperParam.default })
			.taper
	);

	let terrainSettings = $derived<Readonly<Record<string, number>>>(
		resolveParams(
			valleyParams,
			Object.fromEntries(
				Object.entries(valleyParams).map(([key, param]) => [
					key,
					valueFromQuery(key) ?? param.default
				])
			)
		)
	);
	const city = $derived(
		createCitySite(undefined, { ...terrainSettings, seed, recipe: cityscapeRecipe })
	);
	const plan = $derived(
		readCityGrid(
			city,
			valueFromQuery('city') ?? citySiteParams.citySize.default,
			gridVariant,
			seed,
			$parcelLimit
		)
	);
	const recipe = $derived(city.recipe ?? riverCityRecipe);
	// Every step stands on the whole plan, water cells included, so the plan and its crossings are
	// one set of overlays that the focus draws at every step.
	const terrain = $derived(projectCityTerrain(city, plan.grid, plan.plan));
	const maxProfileScale = $derived(terrain.autoHeightScale);
	const districts = $derived(
		readCityscapeDistricts(city, plan, { storeys: $storeys, complexity: $complexity })
	);
	const columns = $derived(readCityColumns(plan.grid, districts, storeyParam.max));
	// Only the step's drawable readers consume these projections. Framing uses column corners.
	const taperField = $derived(createCityTaper(columns, plan.datumZ, recipe.levelHeightM));
	const envelope = $derived(
		projectCityDistricts(
			columns,
			plan.datumZ,
			terrain,
			taperField,
			seed,
			undefined,
			recipe.levelHeightM
		)
	);
	const lattice = $derived(
		createCityLattice(columns, plan.datumZ, latticeVariant, {
			...recipe,
			maxLevels: storeyParam.max
		})
	);
	const members = $derived(
		projectCityLattice(lattice, terrain, taperField, {
			datumZ: plan.datumZ,
			levelHeightM: recipe.levelHeightM
		})
	);
	const holdings = $derived(readCityParcels(city, plan));
	const { planLines, parcelDrawables } = $derived(
		readCityPlanDrawables(terrain, plan.selectedCrossings, holdings)
	);
	const focusState = $derived(
		readCityStepFocus(step, districts.shares, [...planLines, ...parcelDrawables], focus)
	);
	const relief = $derived(city.valley.parameters.relief);
	const subject = $derived(
		readCitySubject(
			view,
			relief,
			readCitySubjectPoints(columns, plan.datumZ, terrain, recipe.levelHeightM)
		)
	);
	const cityFit = $derived(
		readCityFit(relief, subject, valueFromQuery('width'), [
			valueFromQuery('x') ?? 0,
			valueFromQuery('y') ?? 0
		])
	);
	const ground = $derived([...terrain.drawables, ...planLines, ...parcelDrawables]);
	const stock = $derived(readCityStock(city, plan, holdings, columns, terrain, ground));
	type Stock = ReturnType<typeof readCityStock>;
	let stockWork = $state.raw<{ stock: Stock; run: () => boolean }>();
	let settledStock = $state.raw<{ stock: Stock; detail: CityStockDetail }>();
	const stockDetail = $derived(
		step === '03' && settledStock?.stock === stock ? settledStock.detail : undefined
	);

	const peak = $derived(step === '03' ? stock.peakHeightM : districts.peakHeight);
	const { tiles, wires } = $derived(
		readCityStepDrawables(
			step,
			() => (step === '03' ? (stockDetail?.drawables ?? stock.drawables) : envelope.drawables),
			() => members.drawables
		)
	);
	const connections = $derived(stockDetail?.links ?? []);
	const drawables = $derived([...ground, ...tiles, ...wires, ...connections]);
	const presentation = $derived(
		cityPresentation({
			terrain: ground,
			envelope: tiles,
			members: wires,
			connections,
			focus: focusState.active,
			peak: step === '01' ? 0 : peak,
			relief,
			trueScale: profile === 'true',
			maxProfileScale,
			levelHeightM: recipe.levelHeightM,
			storeysPerLevel: recipe.storeysPerLevel,
			taper
		})
	);

	function confirmStock(shown: readonly Drawable[]) {
		if (step !== '03' || shown !== drawables) return;
		const requested = stock;
		if (settledStock?.stock === requested || stockWork?.stock === requested) return;
		const details = requested.readDetails();
		stockWork = {
			stock: requested,
			run() {
				if (step !== '03' || stock !== requested) return false;
				const next = details.next();
				if (!next.done) return true;
				settledStock = { stock: requested, detail: next.value };
				return false;
			}
		};
	}

	const stageProps = {
		get drawables() {
			return drawables;
		},
		get view() {
			return view;
		},
		display: 'normal' as const,
		get label() {
			if (focusState.active === 'parcels' || step === '01')
				return 'City plan showing pedestrian lanes, bridges and holdings';
			if (step === '02') return 'Stepped district heights above the city plan';
			if (step === '03') return 'Occupied buildings on the city height profile';
			return 'Continuous carrier lattice under the stepped district envelope';
		},
		landscape: true,
		interactive: true,
		get presentation() {
			return presentation;
		},
		onRender: confirmStock,
		get frameWork() {
			return step === '03' && stockWork?.stock === stock ? stockWork : undefined;
		},
		// Keep focus and presentation changes from invalidating StageView's navigation fit.
		get fit() {
			return cityFit;
		}
	};

	function drawSeed() {
		const next = Math.floor(Random.create({ seed: seed }).derive('new-city').number() * 2 ** 32);
		const params = new URLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('seed', String(next));
		void goto(resolve(`/city?${params}`), { shallow: true, reset: false, replace: true });
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader title={chapter.title} />
<DemoShell
	heroLabel="City plan, districts and lattice"
	bind:view
	openSections={['city-layout', 'city-size']}
>
	{#snippet primary()}
		<div class="city-steps">
			<ToggleGroup label="City steps" items={steps} bind:value={step} />
		</div>
	{/snippet}
	{#snippet stage()}
		<StageViewer {...stageProps} />
	{/snippet}
	{#snippet sections(portalTo)}
		<SidebarSection value="city-layout" label="Plan and focus">
			<Select
				label="Plan grid"
				items={grids}
				{portalTo}
				bind:value={
					() => gridVariant,
					(value) =>
						(gridVariant =
							cityPlanVariants.find((variant) => variant === value) ?? cityPlanVariants[0])
				}
			/>
			{#if step === '04'}
				<Select
					label="Lattice"
					items={frames}
					{portalTo}
					bind:value={
						() => latticeVariant,
						(value) =>
							(selectedLattice = compatible.find((variant) => variant === value) ?? compatible[0])
					}
				/>
			{/if}
			<Select
				label="Focus"
				items={focusState.items}
				{portalTo}
				bind:value={
					() => focusState.active,
					(value) => (focus = focusChoices.find((choice) => choice === value))
				}
			/>
		</SidebarSection>
		<SidebarSection value="city-size" label="Settlement">
			<Slider
				label={parcelParam.label}
				min={parcelParam.min}
				max={parcelParam.max}
				step={parcelParam.step}
				bind:value={$parcelDraft}
				onCommit={parcelLimit.commit}
			/>
			{#if step !== '01'}
				<Slider
					label={storeyParam.label}
					min={storeyParam.min}
					max={storeyParam.max}
					step={storeyParam.step}
					bind:value={$storeyDraft}
					onCommit={storeys.commit}
				/>
				<Slider
					label={complexityParam.label}
					min={complexityParam.min}
					max={complexityParam.max}
					step={complexityParam.step}
					bind:value={$complexityDraft}
					onCommit={complexity.commit}
				/>
				{#if step !== '03'}
					<Slider
						label={taperParam.label}
						min={taperParam.min}
						max={taperParam.max}
						step={taperParam.step}
						bind:value={taper}
					/>
				{/if}
			{/if}
			<Button label="New city" onclick={drawSeed} />
		</SidebarSection>
		<SidebarSection value="city-terrain" label="Terrain and profile">
			<TerrainControls schema={valleyParams} bind:values={terrainSettings} />
			{#if step !== '01'}
				<ToggleGroup label="Profile" showLabel items={profiles} bind:value={profile} />
			{/if}
		</SidebarSection>
	{/snippet}
</DemoShell>

{#if step !== '01' && focusState.analysis === 'height'}
	<div class="chapter-notes">
		<ScaleLegend
			label="Column height in storeys"
			values={['0', String(cityHeightScaleStoreys / 2), String(cityHeightScaleStoreys)]}
			unit="storeys"
		/>
	</div>
{/if}

<ChapterExplainers {...explainers} />
