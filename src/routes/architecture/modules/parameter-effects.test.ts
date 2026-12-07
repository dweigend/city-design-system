import { readLoopAreaVector } from '../../../lib/core/geometry';
import { graphDefaults } from '$lib/world/architecture-graph';
import { describe, expect, test } from 'bun:test';
import { study as frameAcceptance } from '../../../../scripts/config/local-frame-acceptance';
import { study as pierceAcceptance } from '../../../../scripts/config/pierce-acceptance';
import { study as shellAcceptance } from '../../../../scripts/config/shell-acceptance';
import { study as sinkAcceptance } from '../../../../scripts/config/sink-acceptance';
import { house as slotAcceptance } from '../../../../scripts/config/slot-body-acceptance';
import { study as spanAcceptance } from '../../../../scripts/config/span-acceptance';
import { generate as generateSlotBody } from '../../../../scripts/slot-body-acceptance';
import { defaultLattice, defaults, spanStudyDefaults } from '../../../config/module-study';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { bounds } from '../../../lib/core/geometry';
import { required } from '../../../lib/core/invariant';
import {
	bodyFrameRanges,
	bodyPierceDefaults,
	bodyPlacementRanges,
	bodyShellRanges,
	isAlteredBody,
	type ModuleBody
} from '../../../lib/domain/module-body';
import { spanReach } from '../../../lib/domain/module-connection';
import { spanStudyReach } from './span-study';
import { readSupportForceBalance, type GravityResult } from '../../../lib/domain/structure';
import type { BearResult, BodyModelGeometry } from '../../../lib/world/architecture-graph';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	createEditedStudyPlacementDoc,
	readArchitectureStudyGraph,
	readFrameStudy,
	readPierceStudy,
	readShellStudy,
	readSinkStudy,
	readSpanStudy,
	readStudyPlacementEdit
} from '../../../lib/world/architecture-studies';
import { createExample } from './example';
import { readFrameStudyGroup, readSlotOutlines } from './frame-study-view';
import { readPierceBearing } from './pierce-study';
import { projectStudy, readStudyGeometry, type StudyView } from './projection';
import { sinkRanges } from './sink-study';
import { studySpecimens } from './specimens';
import { prepareSpecimen } from './specimens/run';
import { specimenFixedParameters } from './specimens/specimen';
import { suggestionTools } from './study-controls';
import { opNodeId } from './study-editor';
import { createStudyDoc, readNodeParameters, setStudyParameter } from './study-graph';
import { readStoreyCap } from './study-height';
import { applyLimitedChange, limitNumberEdit } from './study-limits';
import { createStudyRunner } from '../../../lib/world/architecture-studies';
import { readStudySite } from './study-site';
import { createFrameEditDoc, createShapeEditDoc, readDefaultBody } from './study-target';
import { plan, studyBindings } from './study-test-fixture';

/** One timeout for the graph passes of one parameter sweep. */
const sweepMs = /* Exact arithmetic: a minute per sweep on the shared build server. */ 60_000;
const print = (value: unknown) => Bun.hash(JSON.stringify(value)).toString(16);
const kinds = new Map<string, string>();
const radiansPerDegree = /* Exact arithmetic: radians in one degree. */ Math.PI / 180;

/** Every value pair in the list draws a different picture. */
function expectDistinct(label: string, drawings: readonly unknown[]) {
	expect(new Set(drawings.map(print)).size, label).toBe(drawings.length);
}

// The open module study, evaluated as the page does: the live graph over the example plan.
const storeyCap = readStoreyCap(plan.value, defaultLattice);
const system = structuralSystems.ids[0];
const canonical = createStudyDoc({
	lattice: defaultLattice,
	storeys: graphDefaults.defaultStoreys,
	steps: graphDefaults.defaultGrowthSteps,
	suggestions: true,
	system
});

function readModuleStudy(doc: GraphDoc, view: Partial<StudyView> = {}) {
	const runner = createStudyRunner();
	const addressed = runner.readSite(doc, plan);
	if (!addressed.ok) return { ok: false as const, message: addressed.message };
	const site = readStudySite(addressed.value, plan.value, defaultLattice);
	const state = createExample(site);
	const bindings = studyBindings(runner, state);
	const run = runner.readRun(doc, bindings);
	if (!run.ok) return { ok: false as const, message: run.message };
	const geometry = readStudyGeometry(site, run.value);
	const studyView: StudyView = { system, guide: false, envelope: true, ...view };
	const drawables = projectStudy(site, run.value, studyView, {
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
const target = required(readDefaultBody(opened.geometry.bodies), 'default edit target');

/** What the page does for a sidebar number: stop at the last valid value toward the request. */
function expectGraphNumbers(
	doc: GraphDoc,
	validate: (doc: GraphDoc) => boolean,
	draw: (doc: GraphDoc) => unknown,
	options: Parameters<typeof readNodeParameters>[2],
	includeNode: (op: string) => boolean = () => true
) {
	const covered = new Set<string>();
	for (const node of doc.nodes.filter(({ op }) => includeNode(op)))
		for (const parameter of readNodeParameters(node, {}, options)) {
			if (parameter.kind !== 'number') continue;
			const key = `${node.op}/${parameter.id}`;
			covered.add(key);
			const prints = [parameter.min, parameter.max].map((value) => {
				const change = {
					kind: 'parameter',
					nodeId: opNodeId(node.id),
					parameterId: parameter.id,
					value
				} as const;
				const next = applyLimitedChange(doc, change, kinds, validate);
				expect(validate(next), `${key} at ${value}`).toBe(true);
				return draw(next);
			});
			expectDistinct(key, prints);
		}
	return covered;
}

describe('the open module study', () => {
	test('storeys change the picture across the whole range, also in the manual preset', () => {
		const values = [graphDefaults.minStoreys, graphDefaults.defaultStoreys, storeyCap];
		expectDistinct(
			'Storeys',
			values.map(
				(storeys) => drawModuleStudy(setStudyParameter(canonical, 'storeys', storeys)).drawables
			)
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
		'Body and Frame sidebar edits stay valid and change the default target',
		() => {
			const nodes = openedStack.run.graphNodes;
			const edit = readStudyPlacementEdit(fittedStudy, target.id, nodes);
			const { fill, setbackM } = edit.placement;
			const { fill: fillRange, setbackM: setbackRange } = bodyPlacementRanges;
			const { yawDeg } = bodyFrameRanges;
			const buildShape = (fillX: number) =>
				createShapeEditDoc(fittedStudy, target.id, edit.placement, {
					fill: [fillX, fill[1], fill[2]],
					setbackM
				});
			const buildSetback = (value: number) =>
				createShapeEditDoc(fittedStudy, target.id, edit.placement, {
					fill,
					setbackM: value
				});
			const buildFrame = (degrees: number) =>
				createFrameEditDoc(
					fittedStudy,
					target,
					edit.frame,
					{
						yawRad: degrees * radiansPerDegree
					},
					nodes
				);
			const base = print(openedStack.drawables);
			for (const [label, range, from, build] of [
				['Fill', fillRange, fill[0], buildShape],
				['Setback', setbackRange, setbackM, buildSetback],
				['Yaw', yawDeg, 0, buildFrame]
			] as const) {
				const prints = [range.min, range.max].map((end) => {
					const value = limitNumberEdit(from, end, range.step, (next) => readValid(build(next)));
					return print(drawModuleStudy(build(value), { system: 'stack' }).drawables);
				});
				expect(
					prints.some((picture) => picture !== base),
					label
				).toBe(true);
			}
		},
		sweepMs
	);

	test(
		'every number on every graph node changes the picture between its valid ends',
		() => {
			const nodes = openedStack.run.graphNodes;
			const edit = readStudyPlacementEdit(fittedStudy, target.id, nodes);
			const shaped = createShapeEditDoc(fittedStudy, target.id, edit.placement, {
				fill: [bodyPlacementRanges.fill.max - bodyPlacementRanges.fill.step, 1, 1],
				setbackM: edit.placement.setbackM
			});
			const framed = createFrameEditDoc(
				shaped,
				target,
				undefined,
				{ yawRad: radiansPerDegree },
				nodes
			);
			const grown = setStudyParameter(canonical, 'steps', graphDefaults.defaultStoreys);
			const draw = (doc: GraphDoc) => drawModuleStudy(doc).drawables;
			const fitting = expectGraphNumbers(framed, readValid, draw, { storeyCap }, (op) =>
				op.startsWith('body-')
			);
			const growth = expectGraphNumbers(
				grown,
				readValid,
				draw,
				{ storeyCap },
				(op) => !op.startsWith('body-')
			);
			expect(fitting.union(growth)).toEqual(
				new Set([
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
				])
			);
		},
		sweepMs * 2
	);

	test('the graph editor changes the profile of a single box slot', () => {
		const single = required(
			openedStack.geometry.bodies.find(({ cells }) => cells.length === 1),
			'single box'
		);
		const fitted = createEditedStudyPlacementDoc(fittedStudy, single.id, { setbackM: 0.1 });
		const body = required(
			fitted.nodes.find(({ op }) => op === 'body-placement'),
			'body placement node'
		);
		const drawings = ['cell-union', 'box'].map(
			(value) =>
				drawModuleStudy(
					applyLimitedChange(
						fitted,
						{
							kind: 'parameter',
							nodeId: opNodeId(body.id),
							parameterId: 'profile',
							value
						},
						kinds
					)
				).drawables
		);
		expectDistinct('Body profile', drawings);
	});

	test('the branch height is offered only while the tower grows', () => {
		const growth = canonical.nodes.find(({ op }) => op === 'grow-along-axis');
		if (!growth) throw new Error('Expected a growth node');
		const ids = (node: typeof growth) => readNodeParameters(node).map(({ id }) => id);
		expect(ids(growth)).not.toContain('branchStoreys');
		const grown = setStudyParameter(canonical, 'steps', graphDefaults.defaultStoreys);
		const grownNode = required(
			grown.nodes.find(({ op }) => op === 'grow-along-axis'),
			'growth node'
		);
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
				expectGraphNumbers(
					prepared.doc,
					valid,
					(doc) => {
						const outcome = prepared.evaluate(doc);
						if (!outcome.ok) throw new Error(outcome.message);
						const { stair, graph, foundations, docks, site } = outcome.value;
						return [stair?.parts, graph, foundations, docks, site.space.cells.length];
					},
					{ fixed: specimenFixedParameters }
				);
			},
			sweepMs
		);
});

type Sweep = Readonly<{
	label: string;
	seed: number;
	values: readonly number[];
	read: (seed: number, value: number) => unknown;
}>;

const { protrusion } = bodyPierceDefaults;

/** The number controls of the body study sidebars, each on its recorded change seed. */
const sweeps: readonly Sweep[] = [
	{
		label: 'Sink · Insertion depth',
		seed: sinkAcceptance.sinkChangeSeed,
		values: [sinkRanges.depthM.min, sinkRanges.depthM.max],
		read: (seed, depthM) => readSinkStudy(seed, { depthM }).geometry
	},
	{
		label: 'Sink · Joint',
		seed: sinkAcceptance.sinkChangeSeed,
		values: [sinkRanges.clearanceM.min, sinkRanges.clearanceM.max],
		read: (seed, clearanceM) => readSinkStudy(seed, { clearanceM }).geometry
	},
	{
		label: 'Span · Maximum reach',
		seed: spanAcceptance.spanChangeSeed,
		values: [spanStudyReach.min, spanStudyDefaults.spanStudyReachDefaultM, spanReach.max],
		read: (seed, maxSpanM) => readSpanStudy(seed, { maxSpanM }).geometry
	},
	...(['offsetM', 'facets', 'rimM'] as const).map((key): Sweep => ({
		label: `Shell · ${key}`,
		seed: shellAcceptance.shellChangeSeed,
		values: [bodyShellRanges[key].min, bodyShellRanges[key].max],
		read: (seed, value) => readShellStudy(seed, { [key]: value }).geometry
	})),
	{
		label: 'Shell · yaw',
		seed: shellAcceptance.shellChangeSeed,
		values: [bodyFrameRanges.yawDeg.min, bodyFrameRanges.yawDeg.max],
		read: (seed, yawDeg) => readShellStudy(seed, { yawDeg }).geometry
	},
	{
		label: 'Pierce tower · Protrusion',
		seed: pierceAcceptance.pierceChangeSeed,
		values: [protrusion.min, protrusion.max],
		read: (seed, value) => readPierceStudy(seed, { core: 'tower', protrusion: value }).geometry
	}
];

describe('the body study sidebars', () => {
	for (const { label, seed, values, read } of sweeps)
		test(
			`${label}: the recorded seed draws differently at each value`,
			() => {
				expectDistinct(
					label,
					values.map((value) => read(seed, value))
				);
			},
			sweepMs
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
		},
		sweepMs
	);

	test.each(['flat', 'group', 'tower'] as const)(
		'the pierce camera faces a %s shell exit',
		(core) => {
			const { geometry } = readPierceStudy(pierceAcceptance.pierceChangeSeed, { core });
			const bearing = readPierceBearing(geometry);
			const seen = (angle: number) =>
				geometry.openings.filter(({ kind, rimM }) => {
					const [nx, ny] = readLoopAreaVector(rimM);
					return kind === 'pierce' && nx * Math.sin(angle) - ny * Math.cos(angle) > 0;
				}).length;
			expect(seen(bearing)).toBeGreaterThan(0);
			for (const offset of [Math.PI / 2, Math.PI, (3 * Math.PI) / 2])
				expect(seen(bearing)).toBeGreaterThanOrEqual(seen(bearing + offset));
		}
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
				return [study.frames, readSlotOutlines(study.site, study.occupancy)];
			});
			expectDistinct('Frame rule', prints);
			control.onChange('twist');
			expect(chosen).toBe('twist');
		},
		sweepMs
	);
});

type StudyGeometryEvidence = 'sinks' | 'spanSolids' | 'shellSolids' | 'pierces';

const frameVariants = [
	[
		'local frame',
		frameAcceptance.frameChangeSeed,
		(seed) => readFrameStudy(seed, { rule: 'maximum' }),
		null
	],
	['sink', sinkAcceptance.sinkChangeSeed, (seed) => readSinkStudy(seed, {}), 'sinks'],
	['span', spanAcceptance.spanChangeSeed, (seed) => readSpanStudy(seed), 'spanSolids'],
	// The wider shell clears the outside frame column on this seed.
	[
		'shell',
		shellAcceptance.shellChangeSeed,
		(seed) => readShellStudy(seed, { offsetM: bodyShellRanges.offsetM.max }),
		'shellSolids'
	],
	[
		'pierce',
		pierceAcceptance.pierceChangeSeed,
		(seed) => readPierceStudy(seed, { core: 'tower' }),
		'pierces'
	]
] as const satisfies readonly (readonly [
	string,
	number,
	(seed: number) => Pick<ReturnType<typeof readFrameStudy>, 'doc' | 'inputs'>,
	StudyGeometryEvidence | null
])[];

function readStudyWithFrame(
	seed: number,
	study: Pick<ReturnType<typeof readFrameStudy>, 'doc' | 'inputs'>
) {
	const { doc, inputs } = study;
	const frame = {
		...doc,
		nodes: doc.nodes.map((node) =>
			node.op === 'bear' ? { ...node, params: { system: 'frame' } } : node
		)
	};
	return readArchitectureStudyGraph(frame, { seed, inputs });
}

test('the default shell intersects the selected Frame on the shell acceptance seed', () => {
	const seed = shellAcceptance.shellChangeSeed;
	expect(readStudyWithFrame(seed, readShellStudy(seed, {}))).toMatchObject({
		ok: false,
		code: 'frame-collision',
		message: expect.stringContaining('Final body shell overlaps frame member')
	});
});

test.each(frameVariants)(
	'%s applies its altered-body study and routes fitted loads under Frame',
	(_, seed, run, evidence) => {
		const result = readStudyWithFrame(seed, run(seed));
		if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
		const bearing = result.value.nodes.bear as BearResult;
		const gravity = result.value.outputs.gravity as GravityResult;
		const bodies = result.value.outputs.bodies as readonly ModuleBody[];
		const fittedJoints = new Set(
			bodies
				.filter(isAlteredBody)
				.flatMap(({ cells }) => cells.flatMap((cell) => bearing.layout.cellJoints.get(cell) ?? []))
		);
		const fittedLoads = bearing.loads.filter(
			({ joint, forceKN }) => fittedJoints.has(joint) && forceKN > 0
		);
		expect(fittedLoads.length).toBeGreaterThan(0);
		for (const { joint } of fittedLoads) expect(gravity.unsupported).not.toContain(joint);
		expect(gravity.members.some(({ verticalKN }) => verticalKN > 0)).toBe(true);
		expect(readSupportForceBalance(gravity).conserved).toBe(true);
		if (evidence) {
			const geometry = result.value.outputs.geometry as BodyModelGeometry;
			expect(geometry[evidence]?.length).toBeGreaterThan(0);
		}
	}
);

test('slot body routes a partial fill to a Frame foundation', () => {
	const { min, max } = bodyPlacementRanges.fill;
	const { bear, gravity, operations } = generateSlotBody(slotAcceptance.slotHouseChangeSeed, {
		fill: [min, max, max],
		system: 'frame'
	});
	expect(operations).toContainEqual(
		expect.objectContaining({ kind: 'placement', fill: [min, max, max] })
	);
	const loadJoints = required(bear.bodyJoints.house, 'slot body load joints');
	expect(loadJoints.length).toBeGreaterThan(0);
	for (const joint of loadJoints) expect(gravity.unsupported).not.toContain(joint);
	expect(
		gravity.reactions.some(
			({ joint, forceKN }) => bear.foundationJoints.includes(joint) && forceKN > 0
		)
	).toBe(true);
	expect(gravity.balanced).toBe(true);
});
