<script lang="ts">
	import type { GraphDoc } from '$lib/core/dataflow';
	import { GraphEditor, type GraphEditorChange } from '$lib/ui/graph-editor';
	import { applyStudyChange, readEditorGraph } from './study-editor';

	let { doc }: { doc: GraphDoc } = $props();
	let positioned = $state.raw<{ base: GraphDoc; draft: GraphDoc }>();
	const shown = $derived(positioned?.base === doc ? positioned.draft : doc);
	let selected = $state<string>();
	const graph = $derived(readEditorGraph(shown, [], {}, { input: () => [], node: () => [] }));
</script>

<div class="module-graph-panel">
	<GraphEditor
		label="Architecture pipeline"
		nodes={graph.nodes}
		edges={graph.edges}
		{selected}
		onChange={(change: GraphEditorChange) => {
			if (change.kind === 'select') selected = change.nodeId;
			if (change.kind === 'move')
				positioned = { base: doc, draft: applyStudyChange(shown, change, new Map()) };
		}}
	/>
</div>
