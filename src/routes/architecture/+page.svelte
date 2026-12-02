<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { Random } from '../../lib/core/random';
	import { defaultStoreyHeightM } from '../../lib/domain/cell-space';
	import type { HouseStyleName } from '../../lib/domain/house-court';
	import type { DisplayLevel } from '../../lib/scene/focus';
	import { projectFocus, type Display, type View } from '../../lib/scene/stage';
	import { Button } from '../../lib/ui/button';
	import { Select } from '../../lib/ui/select';
	import { Slider } from '../../lib/ui/slider';
	import { ToggleGroup } from '../../lib/ui/toggle-group';
	import ChapterHeader from '../ChapterHeader.svelte';
	import { chapterAt } from '../chapters';
	import ChapterViewer, { type ChapterAspect } from '../ChapterViewer.svelte';
	import {
		dissectMassing,
		dissectionModes,
		massingSheet,
		massingSpecimen,
		massingVariants,
		type MassingVariant
	} from './massing';
	import { parcelShapes, type ParcelShape } from './parcels';
	import { blockInputs, readQuery } from './query';
	import { measureHouse, sheets, single, styleNames } from './sheets';
	import { readStudy, studies, type StudyPainter } from './studies';
	import { townSheet, townStage, type TownDetail, type TownScope, type TownStyles } from './town';

	const chapter = chapterAt('/architecture');
	const initial = readQuery(page.url.searchParams);
	const shapes = Object.entries(parcelShapes).map(([value, { label }]) => ({ value, label }));
	const styleLabels: Record<HouseStyleName, string> = {
		neutral: 'Neutral',
		memphis: 'Memphis',
		archigram: 'Archigram',
		organic: 'Organic'
	};
	const styleItems = styleNames.map((value) => ({ value, label: styleLabels[value] }));
	const levels = [
		{ value: 'full', label: 'Full' },
		{ value: 'silhouette', label: 'Block' },
		{ value: 'pencil', label: 'Pencil' }
	];
	const sheetItems = [
		{ value: 'one', label: 'One house' },
		{ value: 'styles', label: 'All styles' },
		{ value: 'shapes', label: 'All parcels' },
		{ value: 'levels', label: 'Display levels' },
		{ value: 'inputs', label: 'Height × complexity' },
		{ value: 'massing', label: 'Massing operators' },
		...Object.entries(studies).map(([value, { label }]) => ({ value, label })),
		{ value: 'town', label: 'Town' }
	];
	const aspects: readonly ChapterAspect[] = [
		{
			title: 'Setback',
			summary: 'Step the upper storeys back from the frontage.',
			load: () => import('./setback-aspect'),
			source: () => import('./setback-aspect?raw')
		},
		{
			title: 'Membrane sag',
			summary: 'Lower the fabric between fixed grips.',
			load: () => import('./tension-aspect'),
			source: () => import('./tension-aspect?raw')
		}
	];
	const townBlocks = [
		{ value: 'block', label: 'Perimeter block' },
		{ value: 'neighbour', label: 'Neighbouring block' },
		{ value: 'merged', label: 'Merged hall' },
		{ value: 'town', label: 'Two blocks and a hall' },
		{ value: 'all', label: 'Whole town' }
	];
	const detailItems = [
		{ value: 'salient', label: 'Salient' },
		{ value: 'plain', label: 'Plain' }
	];
	const townStyleItems = [
		{ value: 'one', label: 'One style' },
		{ value: 'mixed', label: 'One per block' }
	];
	const scopes: readonly TownScope[] = ['block', 'neighbour', 'merged', 'town', 'all'];
	const scopeOf = (value: string): TownScope => scopes.find((scope) => scope === value) ?? 'block';
	const views = [
		{ value: 'iso', label: 'Iso' },
		{ value: 'plan', label: 'Plan' }
	];
	const massingDisplays = [
		{ value: 'normal', label: 'Solid' },
		{ value: 'transparency', label: 'Transparency' }
	];
	const fullPercent = 100;
	const format = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
	// Look over the lower rear wing into the court, a little steeper than the city view.
	const fit = {
		bearing: (initial.bearing * Math.PI) / 180,
		elevation: (initial.elevation * Math.PI) / 180
	};

	const massingFit = {
		...fit,
		bearing: page.url.searchParams.has('bearing') ? fit.bearing : (328 * Math.PI) / 180
	};

	let shape = $state<ParcelShape>(initial.setup.shape);
	let style = $state<HouseStyleName>(initial.setup.style);
	let height = $state(initial.setup.height);
	let heightDraft = $derived(height);
	let width = $state(initial.setup.width);
	let widthDraft = $derived(width);
	let complexity = $state(initial.setup.complexity);
	let complexityDraft = $derived(complexity);
	let seed = $state(initial.setup.seed);
	let level = $state<DisplayLevel>(initial.setup.level);
	let sheet = $state<string>(initial.sheet);
	let variant = $state<MassingVariant>(massingVariants[0]);
	let dissection = $state<string>('assembled');
	let gap = $state(defaultStoreyHeightM / 2);
	let gapDraft = $derived(gap);
	// Start inside a cell so the cut opens the envelope away from the shared center faces.
	let cut = $state(55);
	let cutDraft = $derived(cut);
	let massingDisplay = $state<Display>('normal');
	let view = $state<View>(initial.view);
	let block = $state<TownScope>(initial.block);
	let townStyles = $state<TownStyles>(initial.styles);
	let detail = $state<TownDetail>(initial.detail);
	let tubeDisplay = $state<'normal' | 'transparency'>('normal');
	const study = $derived(readStudy(sheet));
	let loaded = $state.raw<StudyPainter>();
	let loadFailure = $state(false);
	let retry = $state(0);
	const studyResult = $derived(loaded?.(sheet === 'tubes' ? tubeDisplay : 'normal'));

	$effect(() => {
		if (!study) return;
		void retry;
		let active = true;
		void study.load().then(
			(result) => {
				if (active) loaded = result;
			},
			() => {
				if (active) loadFailure = true;
			}
		);
		return () => {
			active = false;
		};
	});

	function setSheet(value: string) {
		if (value === sheet) return;
		loaded = undefined;
		loadFailure = false;
		sheet = value;
		const params = new SvelteURLSearchParams((page.shallow?.url ?? page.url).search);
		params.set('sheet', value === 'one' ? 'house' : value);
		void goto(resolve(`/architecture?${params}`), {
			state: page.state,
			shallow: true,
			replace: true,
			reset: false
		});
	}

	const setup = $derived({ shape, style, height, width, complexity, seed, level });
	const town = $derived(sheet === 'town' ? townStage(initial.relief) : undefined);
	const townResult = $derived(town && townSheet(town, block, setup, townStyles, detail));
	const specimen = $derived(sheet === 'massing' ? massingSpecimen(shape, style, seed) : undefined);
	const massingResult = $derived(specimen && massingSheet(specimen, variant));
	const gapM = $derived(dissection === 'exploded' ? gap : 0);
	const frame = $derived.by(() => {
		if (specimen) {
			const lift = (specimen.storeys - 1) * gapM;
			const points = specimen.points.map(
				([x, y, z]) => [x, y, z === specimen.space.baseZ ? z : z + lift] as const
			);
			return { ...massingFit, subject: projectFocus(view, massingFit, points) };
		}
		if (townResult)
			return { ...fit, fill: 0.64, subject: projectFocus(view, fit, townResult.points) };
		if (study)
			return {
				...study.fit,
				...(page.url.searchParams.has('bearing') ? { bearing: fit.bearing } : {}),
				...(page.url.searchParams.has('elevation') ? { elevation: fit.elevation } : {})
			};
		return fit;
	});
	const shown = $derived.by(() => {
		if (specimen && massingResult) {
			const cutY =
				dissection === 'section'
					? specimen.minY + ((specimen.maxY - specimen.minY) * cut) / fullPercent
					: undefined;
			return { ...massingResult, drawables: dissectMassing(massingResult, { gapM, cutY }) };
		}
		if (townResult) return townResult;
		if (study) return studyResult ?? { drawables: [], measurements: [] };
		const draw = Object.hasOwn(sheets, sheet) ? sheets[sheet as keyof typeof sheets] : undefined;
		return draw ? { drawables: draw(setup), figures: measureHouse(setup) } : single(setup);
	});
	const measurements = $derived.by(() => {
		if ('measurements' in shown) return shown.measurements;
		return [
			...(townResult
				? [
						{ label: 'Houses', value: String(townResult.count), unit: '' },
						...(townResult.unbuildable.length
							? [
									{
										label: 'Unbuildable parcels',
										value: String(townResult.unbuildable.length),
										unit: ''
									}
								]
							: []),
						{ label: 'Cladding', value: format.format(townResult.triangles), unit: 'triangles' }
					]
				: []),
			{
				label: 'Cells built / void',
				value: `${shown.figures.builtCells} / ${shown.figures.voidCells}`,
				unit: ''
			},
			{ label: 'Floor area', value: format.format(shown.figures.floorAreaM2), unit: 'm²' },
			{ label: 'Court', value: format.format(shown.figures.courtAreaM2), unit: 'm²' },
			{ label: 'Storeys', value: String(shown.figures.storeys), unit: '' }
		];
	});

	function drawSeed() {
		seed = Math.floor(Random.create({ seed }).derive('new-house').number() * 2 ** 32);
	}
</script>

<svelte:head>
	<title>{chapter.title} · City Design System</title>
</svelte:head>

<ChapterHeader number={chapter.number} title={chapter.title} lead={chapter.lead} />

{#snippet styleSelect()}
	<Select
		label="Style"
		items={styleItems}
		bind:value={
			() => style, (value) => (style = styleNames.find((name) => name === value) ?? 'memphis')
		}
	/>
{/snippet}

{#snippet parcelSelect()}
	<Select
		label="Parcel"
		items={shapes}
		bind:value={
			() => shape,
			(value) =>
				(shape = (Object.keys(parcelShapes).find((key) => key === value) ??
					'rectangle') as ParcelShape)
		}
	/>
{/snippet}

<section
	class="chapter-hero grid grid-aside architecture-hero"
	aria-label={specimen ? 'Massing operators' : (study?.label ?? 'House and court on a parcel')}
>
	<div class="stack">
		<!-- Landscape rendering is selected when the stage opens. Specimen sheets share one stage. -->
		{#key Boolean(townResult)}
			<ChapterViewer
				stage={{
					drawables: shown.drawables,
					view,
					display: specimen ? massingDisplay : sheet === 'tubes' ? tubeDisplay : 'normal',
					fit: frame,
					interactive: true,
					landscape: Boolean(townResult),
					label: specimen
						? `Massing operators · ${variant.label}`
						: (study?.label ??
							(townResult
								? 'Parcel houses and their lanes in the default town'
								: 'Court houses of one cell rule in neutral, Memphis, Archigram and organic styles'))
				}}
				{aspects}
				resetKey={sheet}
			>
				{#snippet controls()}
					<Select
						label="Show"
						items={sheetItems}
						bind:value={() => sheet, setSheet}
						portalTo=".chapter-viewer"
					/>
					{#if specimen}
						<Select
							label="Variant"
							items={massingVariants}
							bind:value={
								() => variant.value,
								(choice) =>
									(variant =
										massingVariants.find(({ value }) => value === choice) ?? massingVariants[0])
							}
							portalTo=".chapter-viewer"
						/>
					{/if}
					<ToggleGroup
						label="View"
						items={views}
						bind:value={() => view, (value) => (view = value === 'plan' ? 'plan' : 'iso')}
					/>
					{#if sheet === 'tubes'}
						<ToggleGroup
							label="Fill"
							items={massingDisplays}
							bind:value={
								() => tubeDisplay,
								(value) => (tubeDisplay = value === 'transparency' ? 'transparency' : 'normal')
							}
						/>
					{/if}
				{/snippet}
			</ChapterViewer>
		{/key}
		{#if study && !loaded}
			<p role="status">{loadFailure ? 'Could not load this study.' : 'Loading study…'}</p>
			{#if loadFailure}
				<Button
					label="Retry"
					onclick={() => {
						loadFailure = false;
						retry++;
					}}
				/>
			{/if}
		{/if}
		<dl class="data cluster city-measurements" aria-live={specimen ? 'polite' : undefined}>
			{#each measurements as { label, value, unit } (label)}
				<div>
					<dt>{label}</dt>
					<dd>
						{value}{#if unit}&nbsp;{unit}{/if}
					</dd>
				</div>
			{/each}
		</dl>
	</div>

	<div class="stack">
		{#if specimen}
			<p>
				Setback steps the upper storeys in from the street. Porosity carves terraces and through
				openings while keeping the ground-level route to the court.
			</p>
			<ToggleGroup label="Dissection" items={dissectionModes} bind:value={dissection} />
			{#if dissection === 'exploded'}
				<Slider
					label="Storey gap (m)"
					min={0}
					max={defaultStoreyHeightM}
					step={0.25}
					bind:value={gapDraft}
					onCommit={(value: number) => (gap = value)}
				/>
			{:else if dissection === 'section'}
				<Slider
					label="Cut depth (%)"
					min={0}
					max={fullPercent}
					step={5}
					bind:value={cutDraft}
					onCommit={(value: number) => (cut = value)}
				/>
			{/if}
			<ToggleGroup
				label="Fill"
				items={massingDisplays}
				bind:value={
					() => massingDisplay,
					(value) => (massingDisplay = value === 'transparency' ? 'transparency' : 'normal')
				}
			/>
			{@render styleSelect()}
			{@render parcelSelect()}
			{#if variant.porosity}<Button label="New seed" onclick={drawSeed} />{/if}
		{:else if study}
			{#if sheet === 'docking'}
				<p>
					Rooms seat on outward-facing 3D sockets. Each collar marks where a room meets its carrier.
					Compare the other lattices in the <a href={resolve('/architecture/dock-study')}
						>face docking study</a
					>.
				</p>
			{:else if sheet === 'frame'}
				<p>
					Two roofs and a pair of piers carry the frame over the court. A room plugs into the west
					bay, leaving the east bay open. Follow the load paths in the <a
						href={resolve('/architecture/structure')}>structure study</a
					>.
				</p>
			{:else if sheet === 'tubes'}
				<p>
					The ribbed shell encloses a walking deck. Select Transparency to reveal the smaller water
					pipe beneath it.
				</p>
			{:else}
				<p>
					Three facade bands leave open reveals between courses. Above, fabric spans four corner
					grips at alternating heights and two edge grips. Orange cuffs pick out the attachments.
				</p>
			{/if}
		{:else}
			{#if townResult}
				<p>
					The Town view follows each frontage into the parcel in strips. Doors and steps meet the
					lane, and the wings around a perimeter block share its public court.
				</p>
			{:else}
				<p>
					The parcel is split by the grid rule: one quad per corner through the centre and the edge
					midpoints, once more inside each quad, and storeys of 3.5 m. The house claims cells from
					the alley inward. The innermost ring stays open as the court, and a gate opens the
					shortest way to it.
				</p>
			{/if}
			<p>
				A style is a row of parameters over the same cells. Memphis stacks bold primitive solids in
				flat colour. Archigram raises a grey frame on the cell edges and plugs capsules and services
				into it. Organic rounds every cell into a pod and steps down to a planted court.
			</p>
			<p>
				Study the <a href={resolve('/architecture/structure')}>structure</a> or compare carriers in
				the <a href={resolve('/architecture/dock-study')}>face docking study</a>.
			</p>
			{@render styleSelect()}
			{#if townResult}
				<Select
					label="Block"
					items={townBlocks}
					bind:value={() => block, (value) => (block = scopeOf(String(value)))}
				/>
				<ToggleGroup
					label="Styles"
					items={townStyleItems}
					bind:value={
						() => townStyles, (value) => (townStyles = value === 'mixed' ? 'mixed' : 'one')
					}
				/>
				<ToggleGroup
					label="Detail"
					items={detailItems}
					bind:value={() => detail, (value) => (detail = value === 'plain' ? 'plain' : 'salient')}
				/>
			{:else}
				{@render parcelSelect()}
			{/if}
			<ToggleGroup
				label="Display level"
				items={levels}
				bind:value={() => level, (value) => (level = value as DisplayLevel)}
			/>
			<Button label="New house" onclick={drawSeed} />
			<Slider
				label={blockInputs.height.label}
				min={blockInputs.height.min}
				max={blockInputs.height.max}
				step={blockInputs.height.step}
				bind:value={heightDraft}
				onCommit={(value: number) => (height = value)}
			/>
			<Slider
				label={blockInputs.width.label}
				min={blockInputs.width.min}
				max={blockInputs.width.max}
				step={blockInputs.width.step}
				bind:value={widthDraft}
				onCommit={(value: number) => (width = value)}
			/>
			<Slider
				label={blockInputs.complexity.label}
				min={blockInputs.complexity.min}
				max={blockInputs.complexity.max}
				step={blockInputs.complexity.step}
				bind:value={complexityDraft}
				onCommit={(value: number) => (complexity = value)}
			/>
		{/if}
	</div>
</section>
