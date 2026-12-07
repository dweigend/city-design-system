<script lang="ts">
	import { onMount, type Component, type Snippet } from 'svelte';
	import { InspectorControls, type InspectorControl } from '../inspector';
	import type {
		GraphEditorChange,
		GraphEditorDiagnostic,
		GraphEditorEdge,
		GraphEditorNode,
		GraphEditorPaletteEntry,
		GraphEditorParameter
	} from './types';
	import { readDiagnosticAddress, readGraphEditorView } from './view';

	interface Props {
		/** Accessible name of the graph, such as "Architecture pipeline". */
		label: string;
		nodes: readonly GraphEditorNode[];
		edges: readonly GraphEditorEdge[];
		/** Declared validation and runtime messages, shown on their node, port or edge. */
		diagnostics?: readonly GraphEditorDiagnostic[];
		/** ID of the node whose parameters the inspector shows. */
		selected?: string;
		/** Receives every requested edit; the owner applies it to its document. */
		onChange: (change: GraphEditorChange) => void;
		/** Operations the reader can add as new nodes. */
		palette?: readonly GraphEditorPaletteEntry[];
		/** Owner actions placed before the view controls, such as copy and import. */
		actions?: Snippet;
		/** Portal container for choice menus, for example in fullscreen. */
		portalTo?: string | Element;
	}

	let {
		label,
		nodes,
		edges,
		diagnostics = [],
		selected,
		palette = [],
		onChange,
		actions,
		portalTo
	}: Props = $props();

	type CanvasProps = {
		view: ReturnType<typeof readGraphEditorView>;
		selected?: string;
		label: string;
		palette: readonly GraphEditorPaletteEntry[];
		portalTo?: string | Element;
		onChange: (change: GraphEditorChange) => void;
		onRefuse: (message: string) => void;
		actions?: Snippet;
	};
	let Canvas = $state.raw<Component<CanvasProps>>();
	let failed = $state(false);
	/** Why the last wire was refused; any later edit clears it. */
	let refusal = $state('');
	const view = $derived(readGraphEditorView(nodes, edges, diagnostics));
	const node = $derived(view.nodes.find(({ id }) => id === selected));

	onMount(() => {
		let mounted = true;
		// The flow library touches the DOM on import, so it loads only in the browser.
		void import('./GraphCanvas.svelte')
			.then((module) => {
				if (mounted) Canvas = module.default;
			})
			.catch(() => {
				if (mounted) failed = true;
			});
		return () => {
			mounted = false;
		};
	});

	function control(nodeId: string, parameter: GraphEditorParameter): InspectorControl {
		const change = (value: string | boolean | number) =>
			onChange({ kind: 'parameter', nodeId, parameterId: parameter.id, value });
		if (parameter.kind === 'boolean')
			return { ...parameter, default: parameter.value, onChange: change };
		if (parameter.kind === 'number')
			return { ...parameter, default: parameter.value, commit: 'release', onChange: change };
		return {
			...parameter,
			default: parameter.value,
			onChange: (value: string | number) => change(String(value))
		};
	}
</script>

<section class="graph-editor" aria-label={label}>
	{#if Canvas}
		<Canvas
			{view}
			{selected}
			{label}
			{palette}
			{portalTo}
			{actions}
			onChange={(change: GraphEditorChange) => {
				if (change.kind !== 'select') refusal = '';
				onChange(change);
			}}
			onRefuse={(message: string) => (refusal = message)}
		/>
	{:else}
		<p class="graph-editor-status small" role="status">
			{failed ? 'Could not load the graph editor.' : 'Loading graph…'}
		</p>
	{/if}
	<p class="graph-editor-refusal small" role="status">{refusal}</p>
	{#if node?.parameters?.length}
		<div class="graph-editor-inspector">
			<InspectorControls
				group={{
					id: node.id,
					label: node.label,
					controls: node.parameters.map((parameter) => control(node.id, parameter))
				}}
				{portalTo}
			/>
		</div>
	{:else if node}
		<p class="graph-editor-inspector small">{node.label} has no parameters.</p>
	{/if}
	{#if diagnostics.length}
		<ul class="graph-editor-diagnostics small" aria-label="Graph diagnostics" aria-live="polite">
			{#each diagnostics as diagnostic, index (index)}
				{@const address = readDiagnosticAddress(nodes, edges, diagnostic)}
				<li>
					{#if address}
						<span class="graph-editor-address">{address}</span>
					{/if}
					{diagnostic.message}
				</li>
			{/each}
		</ul>
	{/if}
</section>
