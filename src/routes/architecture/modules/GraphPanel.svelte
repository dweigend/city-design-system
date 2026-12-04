<script lang="ts">
	import { encodeGraphDoc, readGraphDoc, type GraphDoc } from '$lib/core/dataflow';
	import { FilePicker } from '$lib/ui/file-picker';
	import {
		GraphEditor,
		type GraphEditorChange,
		type GraphEditorDiagnostic,
		type GraphEditorParameter,
		type GraphEditorPosition
	} from '$lib/ui/graph-editor';
	import { IconButton } from '$lib/ui/icon-button';
	import type { InspectorControl } from '$lib/ui/inspector';
	import { applyStudyChange, INPUT_PREFIX, readEditorGraph } from './study-editor';

	interface Props {
		doc: GraphDoc;
		/** The canonical wiring with the current settings, restored by the reset action. */
		canonical: GraphDoc;
		/** External inputs of the study and their kinds. */
		inputs: readonly Readonly<{ id: string; kind: string }>[];
		diagnostics: readonly GraphEditorDiagnostic[];
		/** The sidebar controls the graph shares, keyed to an editor node ID or an operation. */
		controls: readonly InspectorControl[];
		owners: Readonly<Record<string, string>>;
		onDoc: (doc: GraphDoc) => void;
	}

	let { doc, canonical, inputs, diagnostics, controls, owners, onDoc }: Props = $props();
	let issue = $state<GraphEditorDiagnostic>();
	let status = $state('');
	let selected = $state<string>();
	let inputPositions = $state.raw<Record<string, GraphEditorPosition>>({});
	const kinds = $derived(new Map(inputs.map(({ id, kind }) => [id, kind])));
	const shown = $derived(issue ? [issue, ...diagnostics] : diagnostics);
	const graph = $derived(readEditorGraph(doc, inputs, inputPositions, describe));

	function toParameter(control: InspectorControl): GraphEditorParameter[] {
		const { id, label } = control;
		if (control.kind === 'boolean') return [{ id, label, kind: 'boolean', value: control.value }];
		if (control.kind === 'number') return [];
		const options = control.options.map((option) => ({ ...option, value: String(option.value) }));
		return [{ id, label, kind: 'choice', value: String(control.value), options }];
	}

	function describe({ id, op }: Readonly<{ id: string; op: string }>) {
		return controls
			.filter((control) => owners[control.id] === id || owners[control.id] === op)
			.flatMap(toParameter);
	}

	function setParameter(parameterId: string, value: string | boolean) {
		const control = controls.find(({ id }) => id === parameterId);
		if (control?.kind === 'boolean') control.onChange(value === true);
		else if (control?.kind === 'choice') {
			const option = control.options.find((choice) => String(choice.value) === value);
			if (option) control.onChange(option.value);
		}
	}

	function edit(change: GraphEditorChange) {
		if (change.kind !== 'select') status = '';
		if (change.kind === 'select') selected = change.nodeId;
		else if (change.kind === 'parameter') setParameter(change.parameterId, change.value);
		else if (change.kind === 'move' && change.nodeId.startsWith(INPUT_PREFIX))
			inputPositions = {
				...inputPositions,
				[change.nodeId.slice(INPUT_PREFIX.length)]: change.position
			};
		else onDoc(applyStudyChange(doc, change, kinds));
	}

	function readText(text: string) {
		status = '';
		let raw: unknown;
		try {
			raw = JSON.parse(text);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			issue = { code: 'invalid-json', message: `The graph is not valid JSON: ${reason}` };
			return;
		}
		const read = readGraphDoc(raw);
		if (!read.ok) {
			issue = { code: read.code, message: read.message };
			return;
		}
		issue = undefined;
		status = 'Graph imported.';
		onDoc(read.value);
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(encodeGraphDoc(doc));
			issue = undefined;
			status = 'Graph JSON copied.';
		} catch {
			status = '';
			issue = { code: 'clipboard-denied', message: 'Could not copy the graph JSON.' };
		}
	}

	async function paste() {
		try {
			readText(await navigator.clipboard.readText());
		} catch {
			status = '';
			issue = {
				code: 'clipboard-denied',
				message: 'Could not read graph JSON from the clipboard.'
			};
		}
	}
</script>

<div class="module-graph-panel">
	<GraphEditor
		label="Architecture pipeline"
		nodes={graph.nodes}
		edges={graph.edges}
		diagnostics={shown}
		{selected}
		onChange={edit}
	>
		{#snippet actions()}
			<IconButton icon="copy" label="Copy graph JSON" onclick={() => void copy()} />
			<IconButton icon="clipboard-paste" label="Paste graph JSON" onclick={() => void paste()} />
			<FilePicker
				icon="upload"
				label="Import graph JSON"
				accept=".json,application/json"
				onfile={(file: File) => void file.text().then(readText)}
			/>
			<IconButton
				icon="reset"
				label="Reset graph"
				onclick={() => {
					issue = undefined;
					status = '';
					onDoc(canonical);
				}}
			/>
		{/snippet}
	</GraphEditor>
	<p class="small module-graph-status" role="status">{status}</p>
</div>
