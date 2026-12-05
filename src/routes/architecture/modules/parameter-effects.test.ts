import { describe, expect, test } from 'bun:test';
import { study as frameAcceptance } from '../../../../scripts/config/local-frame-acceptance';
import { study as pierceAcceptance } from '../../../../scripts/config/pierce-acceptance';
import { study as shellAcceptance } from '../../../../scripts/config/shell-acceptance';
import { study as sinkAcceptance } from '../../../../scripts/config/sink-acceptance';
import { house as slotAcceptance } from '../../../../scripts/config/slot-body-acceptance';
import { study as spanAcceptance } from '../../../../scripts/config/span-acceptance';
import { generate as generateSlotBody } from '../../../../scripts/slot-body-acceptance';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { bounds } from '../../../lib/core/geometry';
import {
	bodyFrameRanges,
	bodyPierceDefaults,
	bodyPlacementRanges,
	bodyShellRanges,
	type ModuleBody
} from '../../../lib/domain/module-body';
import { spanReach } from '../../../lib/domain/module-connection';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	readArchitectureStudyGraph,
	readStudyPlacementEdit,
	readFrameStudy,
	readPierceStudy,
	readShellStudy,
	readSinkStudy,
	readSpanStudy
} from '../../../lib/world/architecture-studies';
import {
	defaultLattice,
	defaultPlanGrid,
	defaults,
	spanStudyDefaults
} from '../../../config/module-study';
import { createExample } from './example';
import { readFrameStudyGroup, readSlotOutlines } from './frame-study-view';
import { readPierceBearing } from './pierce-study';
import { sinkRanges } from './sink-study';
import { projectStudy, readStudyGeometry, type StudyView } from './projection';
import { suggestionTools } from './study-controls';
import { opNodeId } from './study-editor';
import { createStudyDoc, readNodeParameters, setStudyParameter } from './study-graph';
import { readStoreyCap } from './study-height';
import { applyLimitedChange, limitNumberEdit } from './study-limits';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';
import { createFrameEditDoc, createShapeEditDoc, readDefaultBody } from './study-target';
import { studySpecimens } from './specimens';
import { prepareSpecimen } from './specimens/run';
import { specimenFixedParameters } from './specimens/specimen';

/** One timeout for the graph passes of one parameter sweep. */
const sweepMs = /* Exact arithmetic: a minute per sweep on the shared build server. */ 60_000;
const print = (value: unknown) => Bun.hash(JSON.stringify(value)).toString(16);
const kinds = new Map<string, string>();
const radiansPerDegree = /* Exact arithmetic: radians in one degree. */ Math.PI / 180;

/** Every value pair in the list draws a different picture. */
function expectDistinct(label: string, prints: readonly (readonly [unknown, string])[]) {
	for (const [i, [a, first]] of prints.entries())
		for (const [b, second] of prints.slice(i + 1))
			expect(`${label} ${a}→${b}: ${second === first ? 'same' : 'differs'}`).toBe(
				`${label} ${a}→${b}: differs`
			);
}

// The open module study, evaluated as the page does: the live graph over the example plan.
const plan = { revision: defaultPlanGrid, value: createStudyPlan(defaultPlanGrid) };
const storeyCap = readStoreyCap(plan.value, defaultLattice);
const system = structuralSystems.ids[0];
const canonical = createStudyDoc({
	lattice: defaultLattice,
	storeys: defaults.defaultStoreys,
	steps: defaults.defaultGrowthSteps,
	suggestions: true,
	system
});

function readModuleStudy(doc: GraphDoc, view: Partial<StudyView> = {}) {
	const runner = createStudyRunner();
	const addressed = runner.readSite(doc, plan);
	if (!addressed.ok) return { ok: false as const, message: addressed.message };
	const site = readStudySite(addressed.value, plan.value, defaultLattice);
	const state = createExample(site);
	const bindings = {
		plan,
		edits: { revision: 'no-edits', value: new Map() },
		occupancy: { revision: runner.readRevision(state.occupancy), value: state.occupancy },
		placed: { revision: runner.readRevision(state.placed), value: state.placed }
	};
	const run = runner.readRun(doc, bindings);
	if (!run.ok) return { ok: false as const, message: run.message };
	const { occupancy, placed } = run.value;
	const geometry = readStudyGeometry(site, occupancy, run.value.bodies, run.value.foundations);
	const studyView: StudyView = { system, suggestions: true, guide: false, envelope: true, ...view };
	const drawables = projectStudy(site, { ...state, occupancy, placed }, studyView, run.value, {
		...geometry
	});
	return { ok: true as const, site, run: run.value, geometry, drawables };
}

function readValid(doc: GraphDoc) {
	return readModuleStudy(doc).ok;
}

function drawModuleStudy(doc: GraphDoc, view: Partial<StudyView> = {}) {
	const read = readModuleStudy(doc, view);
	if (!read.ok) throw new Error(read.message);
	return read;
}

const fittedStudy = setStudyParameter(canonical, 'system', 'stack');
const opened = drawModuleStudy(canonical);
const openedStack = drawModuleStudy(fittedStudy, { system: 'stack' });
const target = readDefaultBody(opened.geometry.bodies);

/** What the page does for a sidebar number: stop at the last valid value toward the request. */
function setLimited(from: number, to: number, step: number, build: (value: number) => GraphDoc) {
	if (readValid(build(to))) return build(to);
	return build(limitNumberEdit(from, to, step, (value) => readValid(build(value))));
}

describe('the open module study', () => {
	test('storeys change the picture across the whole range, also in the manual preset', () => {
		const values = [defaults.minStoreys, defaults.defaultStoreys, storeyCap];
		expectDistinct(
			'Storeys',
			values.map((storeys) => [
				storeys,
				print(drawModuleStudy(setStudyParameter(canonical, 'storeys', storeys)).drawables)
			])
		);
	});

	test('suggestions show only with a tool whose picture they change', () => {
		const off = setStudyParameter(canonical, 'suggestions', false);
		expect(suggestionTools).toEqual(['connection']);
		const connecting = { connecting: true };
		expect(print(drawModuleStudy(off, connecting).drawables)).not.toBe(
			print(drawModuleStudy(canonical, connecting).drawables)
		);
	});

	test('the default edit target is the largest body, not the hidden ground box', () => {
		if (!target) throw new Error('Expected a default edit target');
		const volume = (body: ModuleBody) => {
			const box = bounds(body.patches.flatMap(({ inset }) => inset));
			return box ? [0, 1, 2].reduce((v, i) => v * (box.max[i] - box.min[i]), 1) : 0;
		};
		const largest = Math.max(...opened.geometry.bodies.map(volume));
		expect(volume(target)).toBe(largest);
		expect(target.id).not.toBe(opened.geometry.bodies[0].id);
		const highlighted = drawModuleStudy(canonical, { selected: target.id }).drawables;
		expect(print(highlighted)).not.toBe(print(opened.drawables));
	});

	test('a placed body stays seated on the ground instead of the floor inset', () => {
		const grounded = opened.geometry.bodies.filter(
			(body) => Math.min(...body.patches.flatMap(({ inset }) => inset.map(([, , z]) => z))) === 0
		);
		expect(grounded.length).toBeGreaterThan(0);
		for (const body of grounded) {
			const { placement } = readStudyPlacementEdit(fittedStudy, body.id);
			const doc = createShapeEditDoc(fittedStudy, body.id, placement, {
				fill: [bodyPlacementRanges.fill.min, placement.fill[1], placement.fill[2]],
				setbackM: placement.setbackM
			});
			const placed = drawModuleStudy(doc).geometry.bodies.find(({ id }) => id === body.id);
			const base = Math.min(
				...(placed?.patches.flatMap(({ inset }) => inset.map(([, , z]) => z)) ?? [Infinity])
			);
			expect(`${body.id} base ${base}`).toBe(`${body.id} base 0`);
		}
	});

	test(
		'every Body and Frame control on the default target changes the picture within valid limits',
		() => {
			if (!target) throw new Error('Expected a default edit target');
			const nodes = openedStack.run.graphNodes;
			const edit = readStudyPlacementEdit(fittedStudy, target.id, nodes);
			const { fill, setbackM } = edit.placement;
			const shape = (axis: number) => (ratio: number) => {
				const next: [number, number, number] = [...fill];
				next[axis] = ratio;
				return createShapeEditDoc(fittedStudy, target.id, edit.placement, { fill: next, setbackM });
			};
			const frame = (change: Parameters<typeof createFrameEditDoc>[3]) =>
				createFrameEditDoc(fittedStudy, target, edit.frame, change, nodes);
			const offset = (axis: number) => (metres: number) => {
				const next: [number, number, number] = [0, 0, 0];
				next[axis] = metres;
				return frame({ offsetM: next });
			};
			const controls = [
				...[0, 1, 2].map((axis) => ({
					label: `Fill ${'XYZ'[axis]}`,
					range: bodyPlacementRanges.fill,
					from: fill[axis],
					build: shape(axis)
				})),
				{
					label: 'Setback',
					range: bodyPlacementRanges.setbackM,
					from: setbackM,
					build: (metres: number) =>
						createShapeEditDoc(fittedStudy, target.id, edit.placement, { fill, setbackM: metres })
				},
				{
					label: 'Frame yaw',
					range: bodyFrameRanges.yawDeg,
					from: 0,
					build: (degrees: number) => frame({ yawRad: degrees * radiansPerDegree })
				},
				...[0, 1].map((axis) => ({
					label: `Offset ${'XY'[axis]}`,
					range: bodyFrameRanges.offsetM,
					from: 0,
					build: offset(axis)
				}))
			];
			const base = print(openedStack.drawables);
			for (const { label, range, from, build } of controls) {
				const prints = [range.min, range.max].map((value) => {
					const doc = setLimited(from, value, range.step, build);
					expect(`${label} ${value}: ${readValid(doc)}`).toBe(`${label} ${value}: true`);
					return [value, print(drawModuleStudy(doc, { system: 'stack' }).drawables)] as const;
				});
				const moved = prints.filter(([, value]) => value !== base);
				expect(`${label}: ${moved.length} of 2 ends change the picture`).not.toBe(
					`${label}: 0 of 2 ends change the picture`
				);
			}
		},
		sweepMs
	);

	test(
		'every number on every graph node changes the picture between its valid ends',
		() => {
			if (!target) throw new Error('Expected a default edit target');
			const nodes = openedStack.run.graphNodes;
			const edit = readStudyPlacementEdit(fittedStudy, target.id, nodes);
			const shaped = createShapeEditDoc(fittedStudy, target.id, edit.placement, {
				fill: [bodyPlacementRanges.fill.max - bodyPlacementRanges.fill.step, 1, 1],
				setbackM: edit.placement.setbackM
			});
			const docs = [
				shaped,
				createFrameEditDoc(shaped, target, undefined, { yawRad: radiansPerDegree }, nodes),
				setStudyParameter(canonical, 'steps', defaults.defaultStoreys)
			];
			const seen = new Set<string>();
			const covered = new Set<string>();
			for (const doc of docs)
				for (const node of doc.nodes)
					for (const parameter of readNodeParameters(node, {}, { storeyCap })) {
						if (parameter.kind !== 'number') continue;
						const key = `${node.op}/${parameter.id}`;
						const instance = `${node.id}/${parameter.id}`;
						if (seen.has(instance)) continue;
						seen.add(instance);
						covered.add(key);
						const prints = [parameter.min, parameter.max].map((value) => {
							const change = {
								kind: 'parameter',
								nodeId: opNodeId(node.id),
								parameterId: parameter.id,
								value
							} as const;
							const next = applyLimitedChange(doc, change, kinds, readValid);
							expect(`${key} ${value}: ${readValid(next)}`).toBe(`${key} ${value}: true`);
							return [value, print(drawModuleStudy(next).drawables)] as const;
						});
						expectDistinct(key, prints);
					}
			expect([...covered].sort()).toEqual(
				[
					'address-space/storeys',
					'body-frame/offsetM.0',
					'body-frame/offsetM.1',
					'body-frame/yawRad',
					'body-placement/fill.0',
					'body-placement/fill.1',
					'body-placement/fill.2',
					'body-placement/setbackM',
					'grow-along-axis/branchStoreys',
					'grow-along-axis/steps'
				].sort()
			);
		},
		sweepMs * 2
	);

	test('the branch height is offered only while the tower grows', () => {
		const growth = canonical.nodes.find(({ op }) => op === 'grow-along-axis');
		if (!growth) throw new Error('Expected a growth node');
		const ids = (node: typeof growth) => readNodeParameters(node).map(({ id }) => id);
		expect(ids(growth)).not.toContain('branchStoreys');
		const grown = setStudyParameter(canonical, 'steps', defaults.defaultStoreys);
		const grownNode = grown.nodes.find(({ op }) => op === 'grow-along-axis');
		if (!grownNode) throw new Error('Expected a growth node');
		expect(ids(grownNode)).toContain('branchStoreys');
	});
});

describe('the specimen graphs', () => {
	for (const specimen of studySpecimens)
		test(
			`${specimen.id}: every offered number changes the run between its valid ends`,
			() => {
				const prepared = prepareSpecimen(specimen);
				const valid = (doc: GraphDoc) => prepared.evaluate(doc).ok;
				const drawn = (doc: GraphDoc) => {
					const outcome = prepared.evaluate(doc);
					if (!outcome.ok) throw new Error(outcome.message);
					const { stair, graph, foundations, docks, site } = outcome.value;
					return print([stair?.parts, graph, foundations, docks, site.space.cells.length]);
				};
				for (const node of prepared.doc.nodes)
					for (const parameter of readNodeParameters(
						node,
						{},
						{ fixed: specimenFixedParameters }
					)) {
						if (parameter.kind !== 'number') continue;
						const key = `${node.op}/${parameter.id}`;
						const prints = [parameter.min, parameter.max].map((value) => {
							const change = {
								kind: 'parameter',
								nodeId: opNodeId(node.id),
								parameterId: parameter.id,
								value
							} as const;
							const next = applyLimitedChange(prepared.doc, change, kinds, valid);
							expect(`${key} ${value}: ${valid(next)}`).toBe(`${key} ${value}: true`);
							return [value, drawn(next)] as const;
						});
						expectDistinct(`${specimen.id} ${key}`, prints);
					}
			},
			sweepMs
		);
});

type Sweep = Readonly<{
	label: string;
	seeds: readonly number[];
	values: readonly number[];
	read: (seed: number, value: number) => unknown;
}>;

const sinkSeeds = sinkAcceptance.sinkSeeds;
const shellSeeds = shellAcceptance.shellSeeds;
const pierceSeeds = pierceAcceptance.pierceSeeds;
const { protrusion } = bodyPierceDefaults;

/** The number controls of the body study sidebars, each over its acceptance seeds. */
const sweeps: readonly Sweep[] = [
	{
		label: 'Sink · Insertion depth',
		seeds: sinkSeeds,
		values: [sinkRanges.depthM.min, sinkRanges.depthM.max],
		read: (seed, depthM) => readSinkStudy(seed, { depthM }).geometry
	},
	{
		label: 'Sink · Joint',
		seeds: sinkSeeds,
		values: [sinkRanges.clearanceM.min, sinkRanges.clearanceM.max],
		read: (seed, clearanceM) => readSinkStudy(seed, { clearanceM }).geometry
	},
	{
		label: 'Span · Maximum reach',
		seeds: spanAcceptance.spanSeeds,
		values: [spanReach.min, spanStudyDefaults.spanStudyReachDefaultM, spanReach.max],
		read: (seed, maxSpanM) => readSpanStudy(seed, { maxSpanM }).geometry
	},
	...(['offsetM', 'facets', 'rimM'] as const).map((key): Sweep => ({
		label: `Shell · ${key}`,
		seeds: shellSeeds,
		values: [bodyShellRanges[key].min, bodyShellRanges[key].max],
		read: (seed, value) => readShellStudy(seed, { [key]: value }).geometry
	})),
	{
		label: 'Shell · yaw',
		seeds: shellSeeds,
		values: [bodyFrameRanges.yawDeg.min, bodyFrameRanges.yawDeg.max],
		read: (seed, yawDeg) => readShellStudy(seed, { yawDeg }).geometry
	},
	{
		label: 'Pierce tower · Protrusion',
		seeds: pierceSeeds,
		values: [protrusion.min, protrusion.max],
		read: (seed, value) => readPierceStudy(seed, { core: 'tower', protrusion: value }).geometry
	}
];

describe('the body study sidebars', () => {
	for (const { label, seeds, values, read } of sweeps)
		test(
			`${label}: every seed stays valid and changes between the values`,
			() => {
				for (const seed of seeds)
					expectDistinct(
						`${label} seed ${seed}`,
						values.map((value) => {
							let drawn: string;
							try {
								drawn = print(read(seed, value));
							} catch (error) {
								drawn = `failed: ${(error as Error).message}`;
							}
							expect(`${label} seed ${seed} at ${value}: ${drawn.startsWith('failed')}`).toBe(
								`${label} seed ${seed} at ${value}: false`
							);
							return [value, drawn] as const;
						})
					);
			},
			sweepMs * 2
		);

	test(
		'with piercing off every facet choice draws its locked count and the ends differ',
		() => {
			const seed = pierceAcceptance.pierceChangeSeed;
			const prints = defaults.pierceStudyFacets.map((facets) => {
				const study = readPierceStudy(seed, { core: 'tower', facets, selection: 'off' });
				expect(study.choices.facets).toBe(facets);
				return [facets, print(study.geometry)] as const;
			});
			expect(prints[0][1]).not.toBe(prints.at(-1)?.[1]);
			for (const value of pierceSeeds)
				for (const facets of defaults.pierceStudyFacets)
					expect(
						readPierceStudy(value, { core: 'tower', facets, selection: 'off' }).choices.facets
					).toBe(facets);
		},
		sweepMs
	);

	test(
		'the pierce camera faces a piercing guest on every tower seed',
		() => {
			for (const seed of pierceSeeds) {
				const { guests } = readPierceStudy(seed, { core: 'tower' });
				const bearing = readPierceBearing(guests);
				const toward = [Math.sin(bearing), -Math.cos(bearing)];
				const seen = guests.filter(
					({ pierces, face: { normal } }) =>
						pierces && normal[0] * toward[0] + normal[1] * toward[1] > 0
				);
				expect(`seed ${seed}: ${seen.length > 0}`).toBe(`seed ${seed}: true`);
			}
		},
		sweepMs
	);

	test(
		'the frame study offers its rule and every rule moves the frames',
		() => {
			let chosen: string | undefined;
			const group = readFrameStudyGroup('individual', (rule) => (chosen = rule));
			const [control] = group.controls;
			if (control?.kind !== 'choice') throw new Error('Expected the frame rule choice');
			const seed = 1;
			const prints = control.options.map(({ value }) => {
				const study = readFrameStudy(seed, { rule: value as 'individual' });
				return [
					value,
					print([study.frames, readSlotOutlines(study.site, study.occupancy)])
				] as const;
			});
			expectDistinct('Frame rule', prints);
			control.onChange('twist');
			expect(chosen).toBe('twist');
		},
		sweepMs
	);
});

const frameVariants = [
	[
		'local frame',
		frameAcceptance.frameChangeSeed,
		(seed) => readFrameStudy(seed, { rule: 'maximum' })
	],
	['sink', sinkAcceptance.sinkChangeSeed, (seed) => readSinkStudy(seed, {})],
	['span', spanAcceptance.spanChangeSeed, (seed) => readSpanStudy(seed)],
	['shell', shellAcceptance.shellChangeSeed, (seed) => readShellStudy(seed)],
	['pierce', pierceAcceptance.pierceChangeSeed, (seed) => readPierceStudy(seed, { core: 'tower' })]
] as const satisfies readonly (readonly [
	string,
	number,
	(seed: number) => Pick<ReturnType<typeof readFrameStudy>, 'doc' | 'inputs'>
])[];

test.each(frameVariants)(
	'%s reports a fitted-body diagnostic when run under Frame',
	(_, seed, run) => {
		const { doc, inputs } = run(seed);
		const frame = {
			...doc,
			nodes: doc.nodes.map((node) =>
				node.op === 'bear' ? { ...node, params: { system: 'frame' } } : node
			)
		};
		const result = readArchitectureStudyGraph(frame, { seed, inputs });
		expect(result.ok ? 'accepted' : [result.code, result.message]).toEqual([
			'invalid-bearing-layout',
			expect.stringContaining('Choose Stack to use a fitted body.')
		]);
	}
);

test('slot body reports a fitted-body diagnostic when run under Frame', () => {
	const { min, max } = bodyPlacementRanges.fill;
	expect(() =>
		generateSlotBody(slotAcceptance.slotHouseChangeSeed, { fill: [min, max, max], system: 'frame' })
	).toThrow('Choose Stack to use a fitted body.');
});
