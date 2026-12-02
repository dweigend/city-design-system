<script lang="ts">
	import { defineChoice, defineInput, resolveInput, type InputValues } from '$lib/core/params';
	import { InspectorControls, ParameterTable, type InspectorGroup } from '$lib/ui/inspector';
	import { IconButton } from '$lib/ui/icon-button';
	import { Sidebar, SidebarSection } from '$lib/ui/sidebar';
	import { Select } from '$lib/ui/select';

	const schema = defineInput({
		width: { label: 'Block width', unit: 'm', default: 12, min: 6, max: 24, step: 1 },
		depth: { label: 'Block depth', unit: 'm', default: 16, min: 8, max: 32, step: 2 },
		grid: { kind: 'boolean', label: 'Show grid', default: true },
		view: defineChoice({
			label: 'Drawing view',
			default: 'plan',
			options: [
				{ value: 'plan', label: 'Plan' },
				{ value: 'axonometric', label: 'Axonometric' },
				{ value: 1, label: 'Section 1' }
			]
		})
	});

	const width = {
		...schema.width,
		kind: 'number',
		id: 'width',
		description: 'Width of the footprint. Applies while dragging.'
	} as const;
	const depth = {
		...schema.depth,
		kind: 'number',
		id: 'depth',
		description: 'Depth of the footprint. Applies on release.'
	} as const;
	const grid = { ...schema.grid, id: 'grid', description: 'Shows the drawing grid.' };
	const view = { ...schema.view, id: 'view', description: 'Projection used for the drawing.' };

	type Values = InputValues<typeof schema>;

	const presets = [
		{ value: 'court', label: 'Courtyard block', overrides: {} },
		{ value: 'terrace', label: 'Terrace block', overrides: { width: 18, depth: 12, grid: false } }
	];
	let presetId = $state('court');
	let values = $state<Values>(resolveInput(schema));
	let drawing = $state(1);
	let presetTrigger = $state<HTMLButtonElement | null>(null);
	const presetValues = $derived(
		resolveInput(schema, presets.find((item) => item.value === presetId)?.overrides)
	);
	const modified = $derived(
		values.width !== presetValues.width ||
			values.depth !== presetValues.depth ||
			values.grid !== presetValues.grid ||
			values.view !== presetValues.view
	);
	const groups = $derived<InspectorGroup[]>([
		{
			id: 'footprint',
			label: 'Footprint',
			controls: [
				{ ...width, value: values.width, onChange: (value: number) => update({ width: value }) },
				{
					...depth,
					value: values.depth,
					commit: 'release',
					onChange: (value: number) => update({ depth: value })
				}
			]
		},
		{
			id: 'drawing',
			label: 'Drawing',
			controls: [
				{ ...grid, value: values.grid, onChange: (value) => update({ grid: value }) },
				{
					...view,
					options: view.options.filter((option) => option.value !== 1 || values.grid),
					value: values.view,
					onChange: (value: string | number) => update({ view: value })
				}
			],
			actions: [{ id: 'new-drawing', label: 'New drawing', onClick: () => (drawing += 1) }]
		}
	]);

	function update(overrides: Partial<Record<keyof Values, unknown>>) {
		const next = resolveInput(schema, { ...values, ...overrides });
		if (!next.grid && next.view === 1) {
			values = { ...next, view: schema.view.default };
		} else {
			values = next;
		}
	}

	function reset() {
		values = presetValues;
	}

	function selectPreset(id: string) {
		presetId = id;
		reset();
	}
</script>

<section class="stack" aria-labelledby="inspector-specimen">
	<h2 id="inspector-specimen">Inspector</h2>
	<div class="inspector-specimen">
		<Sidebar label="Drawing controls" open={['preset', 'footprint']}>
			<SidebarSection value="preset" label="Preset">
				<div class="sidebar-preset">
					<Select
						label="Preset"
						items={presets}
						bind:ref={presetTrigger}
						bind:value={() => presetId, selectPreset}
					/>
					{#if modified}
						<div class="sidebar-status">
							<span class="small" role="status">Modified by inspector</span>
							<IconButton
								label="Reset to preset"
								icon="reset"
								size="s"
								onclick={() => {
									presetTrigger?.focus();
									reset();
								}}
							/>
						</div>
					{/if}
				</div>
			</SidebarSection>
			{#each groups as group (group.id)}
				<SidebarSection value={group.id} label={group.label}>
					<InspectorControls {group} />
					{#if group.id === 'drawing'}
						<p class="small" role="status">Drawing {drawing} · Grid {values.grid ? 'on' : 'off'}</p>
					{/if}
				</SidebarSection>
			{/each}
		</Sidebar>
	</div>
	<ParameterTable parameters={[width, depth, grid, view]} />
</section>
