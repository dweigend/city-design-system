import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import { readLoopCenter } from '../../domain/address-space';
import { spanReach, type SpanParameters } from '../../domain/module-connection';
import { readSpanCandidate } from '../architecture-connections';
import { spanAddress } from './span-study';
import { bodyPlacementDefaults, readPortRef } from '../../domain/module-body';
import type { GravityResult } from '../../domain/structure';
import {
	createArchitecturePipelineDoc,
	createBodyPlacementDoc,
	readArchitectureGraph,
	readSpanStudy,
	type BodyModelGeometry
} from './index';
import { connectionExample, pipelineExample } from './example';

test('authored column carries the upper body to a named lower deck in a different frame', () => {
	const { doc, options } = pipelineExample();
	const { bodies } = connectionExample();
	const floor = bodies
		.find(({ id }) => id === 'm2')
		?.ports.find(({ role }) => role.facing === 'floor');
	const roof = bodies
		.find(({ id }) => id === 'm1')
		?.ports.find(({ role }) => role.facing === 'roof');
	if (!floor || !roof) throw new RangeError('Expected ports on the facing storeys');
	const withSupport = createBodyPlacementDoc(
		doc,
		[{ ...bodyPlacementDefaults, body: 'm2', frame: 'upper' }],
		[
			{
				frame: 'upper',
				parent: 'world',
				pivotM: floor.frame.origin,
				offsetM: [0, 0, 0.75],
				yawRad: 0.18
			}
		],
		[],
		[],
		[{ seat: readPortRef(floor), bearing: readPortRef(roof) }]
	);
	const result = readArchitectureGraph(withSupport, options);
	if (!result.ok) throw new RangeError(result.message);
	const geometry = result.value.outputs.geometry as BodyModelGeometry;
	const gravity = result.value.outputs.gravity as GravityResult;
	expect(geometry.links).toHaveLength(1);
	const [link] = geometry.links;
	expect(link.role).toBe('support');
	expect(link.ends).toEqual([readPortRef(floor), readPortRef(roof)]);
	expect(link.contactsM[1][2]).toBe(roof.frame.origin[2]);
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.members.find(({ id }) => id === link.id)?.verticalKN).toBeGreaterThan(0);
});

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
