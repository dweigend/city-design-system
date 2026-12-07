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
	import { listArchitectureNodes } from '$lib/world/architecture-studies';
	import { applyLimitedChange } from './study-limits';
	import {
		readEditorGraph,
		readEditorRef,
		readOwnRecord,
		readStudyConnectionIssue
	} from './study-editor';
	import { normalizeStudyDoc, readNodeParameters, type ParameterChoices } from './study-graph';

	interface Props {
		doc: GraphDoc;
		/** The canonical wiring with the current settings, restored by the reset action. */
		canonical: GraphDoc;
		/** External inputs of the study and their kinds. */
		inputs: readonly Readonly<{ id: string; kind: string }>[];
		results?: Readonly<Record<string, unknown>>;
		diagnostics: readonly GraphEditorDiagnostic[];
		/** The sidebar controls each external input node shows, keyed by input ID. */
		inputControls: Readonly<Record<string, readonly InspectorControl[]>>;
		/** Choices of the node parameters, which each node reads from its own parameters. */
		choices: ParameterChoices;
		/** Tallest address space the study's cell budget allows. */
		storeyCap?: number;
		/** Node parameters the study fixes, as `op/parameter`; the editor leaves them out. */
		fixed?: ReadonlySet<string>;
		/** Whether the study evaluates a document; a number edit stops at the last valid value. */
		validate?: (doc: GraphDoc) => boolean;
		/** Where floating menus open, such as the fullscreen root of the demo. */
		portalTo?: HTMLElement;
		onEdit?: (change: GraphEditorChange) => void;
		onDoc: (doc: GraphDoc) => void;
	}

	let {
		doc,
		canonical,
		results,
		inputs,
		diagnostics,
		inputControls,
		choices,
		storeyCap,
		fixed,
		validate,
		portalTo,
		onEdit,
		onDoc
	}: Props = $props();
	const palette = listArchitectureNodes()
		.filter(({ requiresAddresses }) => !requiresAddresses)
		.map(({ op, label }) => ({ op, label }));
	let issue = $state<GraphEditorDiagnostic>();
	let status = $state('');
	let selected = $state<string>();
	let inputPositions = $state.raw<Record<string, GraphEditorPosition>>({});
	const kinds = $derived(new Map(inputs.map(({ id, kind }) => [id, kind])));
	const shown = $derived(issue ? [issue, ...diagnostics] : diagnostics);
	const graph = $derived(
		readEditorGraph(doc, inputs, inputPositions, {
			input: (id) => (readOwnRecord(inputControls, id) ?? []).flatMap(toParameter),
			node: (node) => readNodeParameters(node, choices, { storeyCap, fixed }, results?.[node.id])
		})
	);

	function toParameter(control: InspectorControl): GraphEditorParameter[] {
		const { id, label } = control;
		if (control.kind === 'boolean') return [{ id, label, kind: 'boolean', value: control.value }];
		if (control.kind === 'number') {
			const { value, min, max, step } = control;
			return [{ id, label, kind: 'number', value, min, max, step }];
		}
		const options = control.options.map((option) => ({ ...option, value: String(option.value) }));
		return [{ id, label, kind: 'choice', value: String(control.value), options }];
	}

	/** Input nodes stand for sidebar settings, so their parameters go to the sidebar control. */
	function setInputParameter(
		inputId: string,
		parameterId: string,
		value: string | boolean | number
	) {
		const control = readOwnRecord(inputControls, inputId)?.find(({ id }) => id === parameterId);
		if (control?.kind === 'boolean') control.onChange(value === true);
		else if (control?.kind === 'number' && typeof value === 'number') control.onChange(value);
		else if (control?.kind === 'choice') {
			const option = control.options.find((choice) => String(choice.value) === value);
			if (option) control.onChange(option.value);
		}
	}

	function edit(change: GraphEditorChange) {
		if (change.kind === 'select') {
			selected = change.nodeId;
			return;
		}
		status = '';
		const refused = readStudyConnectionIssue(doc, change, kinds);
		issue = refused ? { code: 'refused-wire', message: refused } : undefined;
		if (refused) return;
		if (change.kind === 'delete' && change.nodeId === selected) selected = undefined;
		if (editInput(change)) return;
		if (onEdit) onEdit(change);
		else onDoc(applyLimitedChange(doc, change, kinds, validate, results));
	}

	/** Input nodes live outside the document: their settings and positions stay on the page.
	 * Returns whether the change belonged to an input node. */
	function editInput(change: GraphEditorChange): boolean {
		if (change.kind !== 'parameter' && change.kind !== 'move') return false;
		const input = readEditorRef(change.nodeId);
		if (input?.kind !== 'in') return false;
		if (change.kind === 'parameter') setInputParameter(input.id, change.parameterId, change.value);
		else inputPositions = { ...inputPositions, [input.id]: change.position };
		return true;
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
		onDoc(normalizeStudyDoc(read.value));
	}

	async function readFile(file: File) {
		let text: string;
		try {
			text = await file.text();
		} catch (error) {
			status = '';
			const reason = error instanceof Error ? error.message : String(error);
			issue = { code: 'file-unreadable', message: `Could not read ${file.name}: ${reason}` };
			return;
		}
		readText(text);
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
		{palette}
		{portalTo}
		onChange={edit}
	>
		{#snippet actions()}
			<IconButton icon="copy" label="Copy graph JSON" onclick={() => void copy()} />
			<IconButton icon="clipboard-paste" label="Paste graph JSON" onclick={() => void paste()} />
			<FilePicker
				icon="upload"
				label="Import graph JSON"
				accept=".json,application/json"
				onfile={(file: File) => void readFile(file)}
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
