import { nodes, plan } from './physical.evidence';
import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import type { Vec3 } from '../../core/geometry';
import type { ModuleBody } from '../../domain/module-body';
import type { GravityResult, MemberGraph } from '../../domain/structure';
import {
	createArchitecturePipelineDoc,
	readArchitectureGraph,
	type BodyModelGeometry
} from '../architecture-graph';
import { readVariantAcceptance, type AcceptanceInput } from './index';

function generate(seed: number, malformed: boolean): AcceptanceInput {
	const input = nodes(seed);
	const doc = createArchitecturePipelineDoc({
		addressSpace: { lattice: 'box', sizing: { datumZ: 0, levelHeightM: 3 } },
		bodyOperations: input,
		system: 'stack',
		suggestions: false
	});
	const run = readArchitectureGraph(doc, {
		seed,
		inputs: {
			plan: { value: plan, revision: 'plan' },
			occupancy: { value: new Map(), revision: 'empty' },
			placed: { value: [], revision: 'empty' }
		}
	});
	if (!run.ok) throw new RangeError(run.message);
	const { bodies, geometry, gravity, graph } = run.value.outputs as {
		bodies: readonly ModuleBody[];
		geometry: BodyModelGeometry;
		gravity: GravityResult;
		graph: MemberGraph;
	};
	const bear = {
		graph,
		bodyJoints: Object.fromEntries([
			...bodies.map(({ id }) => [id, [`body/${id}`]]),
			...(geometry.physicalBearings ?? []).map(({ id, seat }) => [id, [`body/${seat.module}`]])
		]),
		foundationJoints: graph.joints.filter(({ support }) => support !== 'free').map(({ id }) => id)
	};
	const [moment, tie] = geometry.physicalBearings ?? [];
	const radius = input[0].params.radiusM;
	const expected = [
		{ frame: 'a', originM: [radius, 0, 0] as Vec3, yawRad: 0 },
		{ frame: 'b', originM: [0, radius, 0] as Vec3, yawRad: Math.PI / 2 }
	];
	return {
		revision: { recipe: 'physical/1', config: 'fixture/1' },
		storeysM: {},
		geometry,
		bear,
		gravity,
		solids: [
			...bodies.flatMap(
				({ id, physical }) => physical?.pieces.map((facesM) => ({ body: id, facesM })) ?? []
			),
			...(geometry.spanSolids ?? [])
		],
		operations: [
			{
				id: 'shaft',
				kind: 'hollow',
				body: 'base',
				use: 'shaft',
				ends: malformed ? 1 : 2,
				marginM: 0.5
			},
			{
				id: 'ribbon',
				kind: 'ribbon',
				body: 'fold',
				uses: input[7].params.uses,
				thicknessM: malformed ? 1 : 0.5
			},
			{
				id: 'frames',
				kind: 'polar',
				frames: malformed ? [{ ...expected[0], yawRad: 1 }] : expected
			},
			{
				id: 'project',
				kind: 'cantilever',
				body: 'arm',
				bearing: required(moment, 'moment').id,
				maxRatio: malformed ? 1 : 2
			},
			{
				id: 'hang',
				kind: 'suspension',
				body: malformed ? 'base' : 'pod',
				bearing: required(tie, 'tie').id
			}
		]
	};
}

test('the Level-4 presence invariants pass across twelve graph variants', () => {
	const { report } = readVariantAcceptance({
		generate,
		seeds: Array.from({ length: 12 }, (_, i) => i),
		paramChanges: [{ label: 'Level-4', params: false }]
	});
	expect(report.variants.flatMap(({ failures }) => failures)).toEqual([]);
	expect(report.coherent).toBe(12);
});

test('each physical presence check rejects incorrect geometry or bearing evidence', () => {
	const { report } = readVariantAcceptance({
		generate,
		seeds: [0],
		paramChanges: [{ label: 'Invalid physical evidence', params: true }]
	});
	expect(report.variants[0].failures.map(({ rule }) => rule)).toEqual(
		expect.arrayContaining([
			'presence:hollow',
			'presence:ribbon',
			'presence:polar',
			'presence:cantilever',
			'presence:suspension'
		])
	);
});

test('cantilever acceptance remeasures the published overhang despite a lower claimed ratio', () => {
	const generateWrongRatio = (seed: number) => {
		const input = generate(seed, false);
		return {
			...input,
			geometry: {
				...input.geometry,
				physicalBearings: input.geometry.physicalBearings?.map((bearing) => ({
					...bearing,
					ratio: 0.1
				}))
			},
			operations: input.operations.map((op) =>
				op.kind === 'cantilever' ? { ...op, maxRatio: 0.5 } : op
			)
		};
	};
	const { report } = readVariantAcceptance({
		generate: generateWrongRatio,
		seeds: [0],
		paramChanges: [{ label: 'Understated ratio', params: false }]
	});
	expect(report.variants[0].failures.map(({ rule }) => rule)).toEqual(['presence:cantilever']);
});
