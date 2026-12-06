import { bodyFrameRanges, bodyPierceDefaults, bodyShellRanges } from '../../domain/module-body';
import { latticeChoices, planGridChoices } from '../architecture-site';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import {
	boxInsertDescription,
	createChoiceParameter,
	createNumberParameter,
	createToggleParameter,
	type NodeDescription,
	type NodeParameterSpec
} from '../architecture-graph';
import { frameRecipe, frameStudyRules } from './frame-study';
import { sinkRanges, sinkRecipe } from './sink-study';
import { defaultSpanMode, spanModes, spanRecipe, spanStudyReach } from './span-study';
import { shellCores, shellRecipe } from './shell-study';
import { pierceCores, pierceRecipe, pierceSelections } from './pierce-study';
import { randomHouseConfigRevision } from './random-house';
import { studyVersion } from './study-recipe';
import { createTectonicHouseParameters, tectonicHouseOp } from './tectonic-recipe';
import { testHouseIds } from './tectonic-sheets';

const versioned = { version: studyVersion } as const;

function recipe(
	op: { id: string; configRevision: string },
	label: string,
	parameters: readonly NodeParameterSpec[],
	choices: Readonly<Record<string, unknown>> = {}
): NodeDescription {
	return {
		op: op.id,
		label,
		create: () => ({ ...versioned, configRevision: op.configRevision, choices }),
		parameters: parameters.map((spec) => ({ ...spec, path: ['choices', ...spec.path] }))
	};
}

const shellChoices = [
	createNumberParameter(['offsetM'], 'Shell offset', bodyShellRanges.offsetM, 'm'),
	createNumberParameter(['facets'], 'Facets', bodyShellRanges.facets),
	createNumberParameter(['rimM'], 'Rim', bodyShellRanges.rimM, 'm'),
	createNumberParameter(['yawDeg'], 'Shell yaw', bodyFrameRanges.yawDeg, '°')
];

export const studyNodeDescriptions: readonly NodeDescription[] = [
	{
		op: 'study-site',
		label: 'Study plan',
		create: () => ({ ...versioned, grid: defaultPlanGrid }),
		parameters: [
			createChoiceParameter(
				['grid'],
				'Plan grid',
				planGridChoices.map(({ id }) => id),
				defaultPlanGrid
			)
		]
	},
	{
		op: 'identify-study-site',
		label: 'Study site',
		create: () => ({ ...versioned, lattice: defaultLattice }),
		parameters: [createChoiceParameter(['lattice'], 'Lattice', latticeChoices, defaultLattice)]
	},
	{ op: 'study-preset', label: 'Study preset', create: () => versioned, parameters: [] },
	{ op: 'carrier-showcase', label: 'Carrier showcase', create: () => versioned, parameters: [] },
	{
		op: 'random-house',
		label: 'Random house',
		create: () => ({ ...versioned, configRevision: randomHouseConfigRevision }),
		parameters: []
	},
	recipe(frameRecipe, 'Frame study', [createChoiceParameter(['rule'], 'Rule', frameStudyRules)], {
		rule: frameStudyRules[0]
	}),
	recipe(sinkRecipe, 'Sink study', [
		createNumberParameter(['depthM'], 'Insertion depth', sinkRanges.depthM, 'm'),
		createNumberParameter(['clearanceM'], 'Joint', sinkRanges.clearanceM, 'm'),
		createToggleParameter(['twoHosts'], 'Two hosts')
	]),
	recipe(spanRecipe, 'Span study', [
		createChoiceParameter(['mode'], 'Mode', spanModes, defaultSpanMode),
		createNumberParameter(['maxSpanM'], 'Reach', spanStudyReach, 'm'),
		createToggleParameter(['blocked'], 'Blocked')
	]),
	recipe(shellRecipe, 'Shell study', [
		...shellChoices,
		createChoiceParameter(['core'], 'Core', shellCores),
		createToggleParameter(['guest'], 'Roof guest')
	]),
	recipe(pierceRecipe, 'Pierce study', [
		...shellChoices,
		createChoiceParameter(['core'], 'Core', pierceCores),
		createChoiceParameter(['selection'], 'Selection', pierceSelections),
		createNumberParameter(['protrusion'], 'Protrusion', bodyPierceDefaults.protrusion)
	]),
	{ op: 'select-span-ports', label: 'Span ports', create: () => versioned, parameters: [] },
	{ op: 'place-study-bodies', label: 'Study bodies', create: () => undefined, parameters: [] },
	{
		op: 'insert-study-guests',
		label: 'Study guests',
		description: boxInsertDescription,
		create: () => undefined,
		parameters: []
	},
	{ op: 'gangway-end-bearings', label: 'Gangway seats', create: () => undefined, parameters: [] },
	{
		op: tectonicHouseOp.id,
		label: 'Tectonic house',
		create: () => createTectonicHouseParameters({ id: testHouseIds[0] }),
		parameters: [createChoiceParameter(['choices', 'id'], 'House', testHouseIds)]
	}
];
