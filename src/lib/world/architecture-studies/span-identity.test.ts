import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../core/dataflow';
import type { Vec3 } from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import { spanReach, type SpanParameters } from '../../domain/module-connection';
import { readSpanCandidate } from '../architecture-connections';
import { spanAddress } from './span-study';
import {
	createArchitecturePipelineDoc,
	readArchitectureGraph,
	type BodyModelGeometry
} from '../architecture-graph';
import { createEditedNode, createStudyRunner, readSpanStudy, createSpanModeDoc } from './index';

test('independent span additions and reordering preserve the existing span and support faces', () => {
	const study = readSpanStudy(1, { mode: 'deck' });
	const first = study.geometry.links.find(({ role }) => role === 'deck');
	if (!first) throw new Error('Expected the original span');
	const owners = new Set(first.ends.map(({ module }) => module));
	const suffix = '-south';
	const south = (id: string) => id + suffix;
	const shifted = ([x, y, z]: Vec3): Vec3 => [x, y - 20, z];
	const cells = study.addressed.space.cells.map(({ id, faces }) => ({
		id,
		center: readLoopCenter(faces.flatMap(({ loop }) => loop))
	}));
	const occupancy = new Map([...study.occupancy].filter(([, id]) => owners.has(id)));
	for (const [cell, id] of [...occupancy]) {
		const here = cells.find((entry) => entry.id === cell);
		const there =
			here &&
			cells.find(({ center }) =>
				center.every((value, axis) => value === shifted(here.center)[axis])
			);
		if (!there) throw new Error('Expected a separate pair of cells south of the original');
		occupancy.set(there.id, south(id));
	}
	const placements = study.layout.placements.filter(({ body }) => owners.has(body));
	const frames = study.layout.frames?.filter(({ frame }) => owners.has(frame)) ?? [];
	const input = {
		addressSpace: spanAddress,
		suggestions: false,
		system: 'stack',
		bodyPlacements: [
			...placements,
			...placements.map((p) => ({
				...p,
				body: south(p.body),
				frame: south(p.frame)
			}))
		],
		bodyFrames: [
			...frames,
			...frames.map((f) => ({
				...f,
				frame: south(f.frame),
				pivotM: shifted(f.pivotM)
			}))
		]
	};
	const options = {
		inputs: {
			...study.inputs,
			plan: { value: study.plan, revision: 'plan' },
			occupancy: { value: occupancy, revision: 'occupancy' }
		}
	};
	function evaluate(spans: readonly SpanParameters[]) {
		const result = readArchitectureGraph(
			createArchitecturePipelineDoc({ ...input, bodySpans: spans }),
			options
		);
		if (!result.ok) throw new Error(result.message);
		return result.value.outputs.geometry as BodyModelGeometry;
	}
	const placed = evaluate([]);
	const second = readSpanCandidate(
		placed.ports.filter(({ owner }) => owner.endsWith(suffix)),
		'deck',
		[],
		spanReach.default
	);
	if (!second) throw new Error('Expected a second span between the southern bodies');
	const original = { mode: 'deck', ends: first.ends } as const;
	const before = evaluate([original]);
	const originalFaces = (geometry: BodyModelGeometry) =>
		geometry.faces.filter(({ parent }) => parent === first.id || parent.startsWith(first.id + '/'));
	expect(originalFaces(before).filter(({ role }) => role === 'span')).toHaveLength(6);
	expect(originalFaces(before).filter(({ role }) => role === 'support')).toHaveLength(12);
	for (const spans of [
		[second, original],
		[original, second]
	]) {
		const after = evaluate(spans);
		expect(after.links.filter(({ role }) => role === 'deck')).toHaveLength(2);
		expect(originalFaces(after)).toEqual(originalFaces(before));
	}
});

test('span off bypasses stages with renamed node IDs', () => {
	const seed = 42;
	const base = readSpanStudy(seed);
	const ids = new Map([
		['span-ensemble', 'my-span'],
		['select-span-ports', 'choose-ports'],
		['body-span', 'fit-span'],
		['occupied-site', 'my-site']
	]);
	const rename = (id: string) => ids.get(id) ?? id;
	const endpoint = <T extends { node: string }>(end: T): T => ({
		...end,
		node: rename(end.node)
	});
	const doc: GraphDoc = {
		...base.doc,
		nodes: base.doc.nodes.map((node) => ({ ...node, id: rename(node.id) })),
		edges: base.doc.edges.map(({ from, to, ...edge }) => ({
			...edge,
			from: endpoint(from),
			to: endpoint(to)
		})),
		inputs: base.doc.inputs?.map((input) => ({ ...input, to: endpoint(input.to) })),
		outputs: Object.fromEntries(
			Object.entries(base.doc.outputs).map(([name, output]) => [name, endpoint(output)])
		)
	};
	const runner = createStudyRunner();
	expect(runner.readRun(doc, base.inputs, { seed }).ok).toBe(true);
	const edited = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.id === 'my-span' ? createEditedNode(node, 'choices.mode', 'off') : node
		)
	};
	const off = createSpanModeDoc(edited, doc);
	expect(off.nodes.some(({ id }) => id === 'choose-ports' || id === 'fit-span')).toBe(false);
	const still = runner.readRun(off, base.inputs, { seed });
	expect(still.ok && still.value.geometry?.links).toEqual([]);
	const deck = {
		...off,
		nodes: off.nodes.map((node) =>
			node.id === 'my-span' ? createEditedNode(node, 'choices.mode', 'deck') : node
		)
	};
	const restored = runner.readRun(createSpanModeDoc(deck, off), base.inputs, { seed });
	expect(restored.ok && restored.value.geometry?.links.some(({ role }) => role === 'deck')).toBe(
		true
	);
});
