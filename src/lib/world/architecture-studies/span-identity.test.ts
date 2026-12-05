import { expect, test } from 'bun:test';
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
import { readSpanStudy } from './index';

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
