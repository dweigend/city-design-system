import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import {
	generatePierceStudy,
	generateSinkStudy,
	generateSpanStudy,
	runVariantAcceptance,
	type AcceptanceInput
} from './index';
import { cleanSpecimen, variantAcceptanceExample } from './example';
import { boxFaces, solidBox } from './box.evidence';
import { th26 } from './th-26.evidence';

test('reports the twelve known opening margin failures in the th-26 copy', () => {
	const { report } = runVariantAcceptance({
		generate: () => th26,
		seeds: [26],
		paramChanges: [{ label: 'th-26 copy', params: undefined }]
	});
	const margins = report.variants[0].failures.filter(({ rule }) => rule === 'L2');
	expect(margins.map(({ subjects }) => subjects[0]).sort()).toEqual([
		'arched-door',
		'mint-upper-loggia',
		'navy-upper-slot',
		'navy-west-1',
		'navy-west-1',
		'navy-west-2',
		'navy-west-2',
		'navy-west-3',
		'navy-west-3',
		'studio-window',
		'yellow-roof-box-slot',
		'yellow-roof-box-slot'
	]);
	expect(report.coherent).toBe(0);
});

test('accepts a clean fixture and computes diversity within each parameter set', () => {
	const { report, contactSheet } = variantAcceptanceExample();
	expect(report.coherent).toBe(2);
	expect(report.total).toBe(2);
	expect(
		report.diversity[0].metrics.find(({ name }) => name === 'widthToHeight')?.standardDeviation
	).toBe(0.125);
	expect(report.variants[0].measures?.freeNumbers).toBeNull();
	expect(JSON.parse(JSON.stringify(report))).toEqual(report);
	expect(contactSheet.map(({ label, seed, coherent }) => [label, seed, coherent])).toEqual([
		['Windowed house', 0, true],
		['Windowed house', 1, true]
	]);
});

test('rejects a declared frame with identity yaw and a pierce with no guest protrusion', () => {
	const clean = cleanSpecimen();
	const input: AcceptanceInput = {
		...clean,
		operations: [
			{ id: 'turned-house', kind: 'frame', frame: 'turned' },
			{
				id: 'through-wall',
				kind: 'pierce',
				guest: 'missing',
				shell: 'house',
				anchors: [],
				envelopes: [],
				openings: ['front-window']
			}
		],
		frames: [
			{
				version: 'body-model/1',
				frame: 'turned',
				parent: 'world',
				pivotM: [0, 0, 0],
				offsetM: [0, 0, 0],
				yawRad: 0
			}
		],
		geometry: {
			...clean.geometry,
			faces: clean.geometry.faces.map((face) => ({ ...face, frame: 'turned' })),
			openings: clean.geometry.openings.map((opening) => ({ ...opening, kind: 'pierce' }))
		}
	};
	expect(evaluate(input).map(({ rule }) => rule)).toEqual(['presence:frame', 'presence:pierce']);
});

test('rejects an engulfed solid even when a pierce is declared for the same guest', () => {
	const clean = cleanSpecimen();
	const item = [0.7, 1.3, 1, 2, 1, 2] as const;
	const input: AcceptanceInput = {
		...clean,
		geometry: { ...clean.geometry, faces: [...clean.geometry.faces, ...boxFaces('nested', item)] },
		solids: [...clean.solids, solidBox('nested', item)],
		operations: [
			{
				id: 'pierced',
				kind: 'pierce',
				guest: 'nested',
				shell: 'house',
				anchors: [],
				envelopes: [],
				openings: ['front-window']
			}
		]
	};
	expect(evaluate(input).filter(({ rule }) => rule === 'clipping')[0].subjects).toEqual([
		'house',
		'nested'
	]);
});

test('a guest through a bare window is no pierce: it lacks a collar and an anchoring body', () => {
	const clean = cleanSpecimen();
	const guestBox = [2.4, 3.6, -1.5, 1.5, 1.3, 2.7] as const;
	const input: AcceptanceInput = {
		...clean,
		geometry: {
			...clean.geometry,
			faces: [...clean.geometry.faces, ...boxFaces('guest', guestBox)],
			openings: clean.geometry.openings.map((opening) => ({ ...opening, kind: 'pierce' }))
		},
		solids: [...clean.solids, solidBox('guest', guestBox)],
		bear: { ...clean.bear, bodyJoints: { ...clean.bear.bodyJoints, guest: ['house'] } },
		operations: [
			{
				id: 'pierced',
				kind: 'pierce',
				guest: 'guest',
				shell: 'house',
				anchors: [],
				envelopes: [],
				openings: ['front-window']
			}
		]
	};
	const messages = (variant: AcceptanceInput) => evaluate(variant).map(({ message }) => message);
	expect(evaluate(input).map(({ rule }) => rule)).toEqual(['presence:pierce', 'presence:pierce']);
	expect(messages(input)).toEqual([
		'Guest does not continue into its anchoring body',
		'Collar does not close around the opening'
	]);
	const falseCut: AcceptanceInput = {
		...input,
		geometry: {
			...input.geometry,
			faces: input.geometry.faces.map((face) =>
				face.id.face === '-y' && face.parent === 'house'
					? {
							...face,
							role: 'reveal',
							opening: 'front-window',
							holesM: [
								face.holesM[0].map((point, index) =>
									index === 1 ? [point[0] + 0.25, point[1], point[2]] : point
								)
							]
						}
					: face
			)
		}
	};
	expect(messages(falseCut)).toContain('Shell plate has no cut for the opening');
});

test('continues a batch when a seed fails to generate', () => {
	const { report } = runVariantAcceptance({
		seeds: [1, 2],
		paramChanges: [{ label: 'Batch', params: null }],
		generate(seed) {
			if (seed === 1) throw new RangeError('Rejected geometry');
			return cleanSpecimen();
		}
	});
	expect(report.coherent).toBe(1);
	expect(report.variants[0].failures).toEqual([
		{ rule: 'input', subjects: [], message: 'Rejected geometry' }
	]);
	expect(report.variants[1].failures).toEqual([]);
});

function evaluate(input: AcceptanceInput) {
	return runVariantAcceptance({
		generate: () => input,
		seeds: [26],
		paramChanges: [{ label: 'Check', params: null }]
	}).report.variants[0].failures;
}

function shellFixture(
	westM: number,
	eastM: number,
	options: { yawRad?: number; baseM?: number; slitM?: number } = {}
) {
	const clean = cleanSpecimen();
	const { yawRad = 0, baseM = 0, slitM } = options;
	const [c, s] = [Math.cos(yawRad), Math.sin(yawRad)];
	const turn = ([x, y, z]: Vec3): Vec3 => [
		3 + c * (x - 3) - s * (y - 2),
		2 + s * (x - 3) + c * (y - 2),
		z
	];
	// A slit splits the east wall at y = 2 into two walls that never meet.
	const east =
		slitM === undefined
			? [[6.5, 7, -1, 5, baseM, eastM] as const]
			: [
					[6.5, 7, -1, 2 - slitM / 2, baseM, eastM] as const,
					[6.5, 7, 2 + slitM / 2, 5, baseM, eastM] as const
				];
	const wings = [
		[-1, -0.5, -1, 5, baseM, westM],
		...east,
		[-0.5, 6.5, -1, -0.5, baseM, 4.2],
		[-0.5, 6.5, 4.5, 5, baseM, 4.2]
	] as const;
	const shellFaces = wings.flatMap((wall, index) =>
		boxFaces('shell', wall).map((face) => ({
			...face,
			id: { ...face.id, face: `${index}-${face.id.face}` },
			role: 'shell' as const,
			frame: 'shell-frame',
			outerM: face.outerM.map(turn)
		}))
	);
	const solids = wings.map((wall) => solidBox('shell', wall));
	return {
		...clean,
		geometry: { ...clean.geometry, faces: [...clean.geometry.faces, ...shellFaces] },
		solids: [
			...clean.solids,
			...solids.map(({ body, facesM }) => ({ body, facesM: facesM.map((ring) => ring.map(turn)) }))
		],
		bear: { ...clean.bear, bodyJoints: { ...clean.bear.bodyJoints, shell: ['house'] } },
		operations: [{ id: 'shell-op', kind: 'shell', body: 'shell', core: ['house'] }]
	} satisfies AcceptanceInput;
}

const shellPresence = (input: AcceptanceInput) =>
	evaluate(input).filter(({ rule }) => rule === 'presence:shell');

test('counts distinct raised exterior shell facets', () => {
	const rim = (input: AcceptanceInput) =>
		shellPresence(input).filter(({ message }) => message.startsWith('Too few'));
	expect(rim(shellFixture(4.2, 4.2)).map(({ measured }) => measured)).toEqual([0]);
	expect(rim(shellFixture(5, 4.2)).map(({ measured }) => measured)).toEqual([1]);
	expect(rim(shellFixture(5, 5))).toEqual([]);
});

test('rejects an offset copy and a parapet, and accepts a turned shell', () => {
	expect(
		shellPresence(shellFixture(5, 5)).map(({ message, measured }) => [message, measured])
	).toEqual([['Shell outline is an offset copy of its core', 0]]);
	expect(shellPresence(shellFixture(5, 5, { yawRad: 0.09 }))).toEqual([]);
	expect(
		shellPresence(shellFixture(5, 5, { yawRad: 0.09, baseM: 3 })).map(({ message }) => message)
	).toEqual([
		'Shell does not enclose its core at figure height',
		'Shell outline is an offset copy of its core',
		'Too few exterior shell facets rise above the core'
	]);
});

test('rejects a shell with a narrow slit at figure height', () => {
	expect(
		shellPresence(shellFixture(5, 5, { yawRad: 0.09, slitM: 0.02 })).map(({ message }) => message)
	).toEqual(['Shell does not enclose its core at figure height']);
});

test('rejects a bearing off the body and measures the overhang from a real contact', () => {
	const clean = cleanSpecimen();
	const bearing = (z: number): AcceptanceInput => ({
		...clean,
		operations: [
			{
				id: 'canopy',
				kind: 'canopy',
				body: 'house',
				axis: [1, 0],
				bearings: [
					{
						joint: 'house',
						patchM: [
							[0, 0, z],
							[1, 0, z],
							[1, 4, z],
							[0, 4, z]
						]
					}
				]
			}
		]
	});
	const input = bearing(0);
	expect(
		evaluate({ ...input, bear: { ...clean.bear, foundationJoints: [] } }).map(({ rule }) => rule)
	).toEqual(['L6', 'L6', 'presence:canopy']);
	expect(evaluate(input).find(({ rule }) => rule === 'presence:canopy')?.measured).toBe(5);
	expect(evaluate(bearing(-100))).toEqual([
		{
			rule: 'presence:canopy',
			subjects: ['canopy', 'house', 'house'],
			message: 'Bearing patch misses a founded contact on the body surface'
		}
	]);
});

test('a nonidentity frame label cannot stand in for transformed geometry', () => {
	const clean = cleanSpecimen();
	const frame = 'turned';
	const input: AcceptanceInput = {
		...clean,
		operations: [{ id: frame, kind: 'frame', frame }],
		frames: [
			{
				version: 'body-model/1',
				frame,
				parent: 'world',
				pivotM: [0, 0, 0],
				offsetM: [0, 0, 0],
				yawRad: 1
			}
		],
		geometry: { ...clean.geometry, faces: clean.geometry.faces.map((face) => ({ ...face, frame })) }
	};
	expect(evaluate(input)).toEqual(
		expect.arrayContaining([expect.objectContaining({ rule: 'presence:frame' })])
	);
});

test('tower rule measures a pierce on every seeded house', () => {
	for (const seed of [5, 6, 8]) {
		const input = generatePierceStudy(seed, { core: 'tower', selection: 'rule' });
		expect(input.geometry.openings.some(({ kind }) => kind === 'pierce')).toBe(true);
	}
});

test('acceptance detects missing insert evidence and measures a shifted span threshold', () => {
	const sink = generateSinkStudy(0, {});
	expect(evaluate({ ...sink, geometry: { ...sink.geometry, sinks: [] } })).toEqual(
		expect.arrayContaining([expect.objectContaining({ rule: 'presence:sink' })])
	);
	const span = generateSpanStudy(0, { mode: 'deck' });
	const [door, ...others] = span.geometry.openings;
	expect(span.geometry.datums.length).toBeGreaterThan(0);
	const moved = { ...door, rimM: door.rimM.map(([x, y, z]): Vec3 => [x, y, z + 0.25]) };
	expect(
		evaluate({ ...span, geometry: { ...span.geometry, openings: [moved, ...others] } })
	).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ rule: 'L1', measured: expect.closeTo(0.25) })
		])
	);
});

test('a pierce must also reach its independently specified anchor depth', () => {
	const input = generatePierceStudy(4, { core: 'flat' });
	const operations = input.operations.map((operation) =>
		operation.kind === 'insert-intent' && operation.mode === 'pierce'
			? { ...operation, depthM: operation.depthM + 0.25 }
			: operation
	);
	expect(evaluate({ ...input, operations })).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ rule: 'presence:pierce', measured: expect.any(Number) })
		])
	);
});
