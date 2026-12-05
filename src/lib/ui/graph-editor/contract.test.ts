import { expect, test } from 'bun:test';
import { defaults } from '../../../config/graph-editor';
import { edges, example, nodes } from './example';
import {
	readConnectionIssue,
	readDiagnosticAddress,
	readGraphEditorView,
	readStartViewport,
	type GraphEditorEdge,
	type GraphEditorNode
} from './index';

const { columnGapPx, lineHeightPx, slotGapPx, bandGapPx, wrapColumns, fitPaddingPx, readableZoom } =
	defaults;
// A node with one input and one output is four lines tall.
const passHeight = 4 * lineHeightPx;
const chain = (count: number) => {
	const ids = Array.from({ length: count }, (_, i) => `n${i}`);
	const chainNodes: GraphEditorNode[] = ids.map((id) => ({
		id,
		label: id,
		op: 'pass',
		inputs: [{ name: 'in' }],
		outputs: [{ name: 'out' }]
	}));
	const chainEdges: GraphEditorEdge[] = ids.slice(1).map((id, i) => ({
		id: `e${i}`,
		from: { node: ids[i], port: 'out' },
		to: { node: id, port: 'in' }
	}));
	return { chainNodes, chainEdges };
};
const at = (view: ReturnType<typeof readGraphEditorView>, id: string) =>
	view.nodes.find((node) => node.id === id)?.position;

test('ranks run left to right, and an explicit position wins', () => {
	const view = example();
	expect(at(view, 'seed')).toEqual({ x: 0, y: 0 });
	expect(at(view, 'double')).toEqual({ x: columnGapPx, y: 0 });
	expect(at(view, 'total')).toEqual({ x: 600, y: 40 });
});

test('moving one node keeps every other node in place', () => {
	const before = readGraphEditorView(nodes, edges);
	const moved = nodes.map((node) =>
		node.id === 'seed' ? { ...node, position: { x: -90, y: 300 } } : node
	);
	const after = readGraphEditorView(moved, edges);
	expect(at(after, 'seed')).toEqual({ x: -90, y: 300 });
	expect(at(after, 'double')).toEqual(at(before, 'double'));
});

test('a source sits just before its nearest consumer and shares that column with peers', () => {
	const { chainNodes, chainEdges } = chain(3);
	const source: GraphEditorNode = {
		id: 'late',
		label: 'late',
		op: 'value',
		role: 'input',
		inputs: [],
		outputs: [{ name: 'value' }]
	};
	const view = readGraphEditorView(
		[...chainNodes, source],
		[
			...chainEdges,
			{ id: 'late-n2', from: { node: 'late', port: 'value' }, to: { node: 'n2', port: 'in' } }
		]
	);
	expect(at(view, 'late')).toEqual({ x: columnGapPx, y: passHeight + slotGapPx });
});

test('long chains wrap into bands of the configured rank count', () => {
	const { chainNodes, chainEdges } = chain(wrapColumns + 1);
	const view = readGraphEditorView(chainNodes, chainEdges);
	expect(at(view, `n${wrapColumns - 1}`)).toEqual({ x: (wrapColumns - 1) * columnGapPx, y: 0 });
	expect(at(view, `n${wrapColumns}`)).toEqual({
		x: 0,
		y: passHeight + slotGapPx + bandGapPx
	});
});

test('diagnostics attach to their node, port and edge; the rest stay general', () => {
	const view = readGraphEditorView(nodes, edges, [
		{ message: 'missing', nodeId: 'total', port: 'b' },
		{ message: 'kinds differ', edgeId: 'seed-double', nodeId: 'double', port: 'value' },
		{ message: 'stale', nodeId: 'gone' },
		{ message: 'bad JSON' }
	]);
	const total = view.nodes.find(({ id }) => id === 'total');
	const double = view.nodes.find(({ id }) => id === 'double');
	expect(total).toMatchObject({ status: 'error', messages: ['missing'], portIssues: ['b'] });
	expect(double).toMatchObject({ status: 'error', portIssues: ['value'] });
	expect(view.nodes.find(({ id }) => id === 'seed')?.status).toBe('ok');
	expect(view.edges.map(({ status }) => status)).toEqual(['error', 'ok']);
	expect(view.general.map(({ message }) => message)).toEqual(['stale', 'bad JSON']);
});

test('a diagnostic address names node labels and ports, not internal IDs', () => {
	const labelled = nodes.map((node) => ({ ...node, label: node.id.toUpperCase() }));
	const read = (diagnostic: Parameters<typeof readDiagnosticAddress>[2]) =>
		readDiagnosticAddress(labelled, edges, diagnostic);
	expect(read({ message: 'm', nodeId: 'total', port: 'b' })).toBe('TOTAL.b');
	expect(read({ message: 'm', edgeId: 'seed-double', nodeId: 'double' })).toBe(
		'SEED.value → DOUBLE.value'
	);
	expect(read({ message: 'm', nodeId: 'gone' })).toBe('gone');
	expect(read({ message: 'm' })).toBeUndefined();
});

test('cyclic wiring still places every node', () => {
	const { chainNodes, chainEdges } = chain(2);
	const loop = { id: 'back', from: { node: 'n1', port: 'out' }, to: { node: 'n0', port: 'in' } };
	const view = readGraphEditorView(chainNodes, [...chainEdges, loop]);
	expect(view.nodes.every(({ position }) => Number.isFinite(position.x + position.y))).toBe(true);
});

test('a small graph opens whole and centred, a large one at its start at a readable zoom', () => {
	const panel = { width: 400, height: 300 };
	const small = readStartViewport({ x: 0, y: 0, width: 200, height: 100 }, panel);
	expect(small.zoom).toBeGreaterThanOrEqual(readableZoom);
	expect(small.x + 100 * small.zoom).toBeCloseTo(panel.width / 2);
	expect(small.y + 50 * small.zoom).toBeCloseTo(panel.height / 2);

	const large = readStartViewport({ x: -40, y: 20, width: 2000, height: 1200 }, panel);
	expect(large.zoom).toBe(readableZoom);
	expect(large.x - 40 * large.zoom).toBeCloseTo(fitPaddingPx);
	expect(large.y + 20 * large.zoom).toBeCloseTo(fitPaddingPx);
});

test('a wire must join an output to an input of the same kind without closing a loop', () => {
	const text: GraphEditorNode = {
		id: 'label',
		label: 'label',
		op: 'text',
		inputs: [{ name: 'value', kind: 'text' }],
		outputs: [{ name: 'value', kind: 'text' }]
	};
	const all = [...nodes, text];
	const wire = (from: string, out: string, to: string, port: string, moving?: string) =>
		readConnectionIssue(all, edges, { node: from, port: out }, { node: to, port }, moving);
	expect(wire('seed', 'value', 'total', 'b')).toBeUndefined();
	// The new wire replaces the writer of total.a, so it closes no loop.
	expect(wire('seed', 'value', 'total', 'a')).toBeUndefined();
	expect(wire('double', 'value', 'label', 'value')).toBe(
		'value takes text, but value gives number.'
	);
	expect(wire('double', 'value', 'double', 'value')).toBe('double cannot feed itself.');
	expect(wire('total', 'sum', 'double', 'value')).toBe(
		'total already depends on double; this wire would close a loop.'
	);
	expect(wire('total', 'sum', 'seed', 'value')).toBe('Connect an output to an input.');
	// Moving the only wire out of double lifts the loop it would otherwise close.
	expect(wire('total', 'sum', 'double', 'value', 'double-total')).toBeUndefined();
});
