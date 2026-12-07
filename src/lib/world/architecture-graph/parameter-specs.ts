import { organicNodeSpecs } from './organic-node-specs';
import { graphDefaults as defaults, externalStair } from '../../../config/architecture-growth';
import { worldBodyFrame } from '../../domain/module-body';
import { latticeChoices } from '../architecture-site';
import { structuralSystems } from '../architecture-structure';
import { externalStairFigures } from './external-stair';
import { growthStepRange } from './grow-along-axis';

import {
	createChoiceParameter,
	createNumberParameter,
	createToggleParameter,
	readShortId,
	type NodeDescription,
	type Range
} from './parameter-fields';
import { bodyNodeSpecs } from './body-parameter-specs';
import { physicalNodeSpecs } from './physical-node-specs';

const storeyRange: Range = {
	min: defaults.minStoreys,
	max: defaults.maxStoreys,
	step: defaults.storeyStep,
	default: defaults.defaultStoreys
};
const text = (value: unknown) =>
	typeof value === 'string' && value ? readShortId(value) : undefined;

const lattice = 'box';
const sizing = {
	datumZ: worldBodyFrame.originM[2],
	levelHeightM: defaults.defaultStoreyHeightM,
	maxLevels: defaults.maxStoreys
};

/** Defaults and editable parameter paths for every registered library operation. */
export const architectureNodeSpecs = [
	{
		op: 'address-space',
		label: 'Address space',
		create: () => ({
			lattice,
			sizing,
			storeys: defaults.defaultStoreys,
			basement: false
		}),
		parameters: [
			createChoiceParameter(['lattice'], 'Lattice', latticeChoices, lattice),
			createNumberParameter(['storeys'], 'Storeys', storeyRange),
			createToggleParameter(['basement'], 'Basement')
		]
	},
	{ op: 'define-port', label: 'Port', create: () => undefined, parameters: [] },
	{ op: 'match-ports', label: 'Port matches', create: () => undefined, parameters: [] },
	{ op: 'check-clearance', label: 'Clearance check', create: () => undefined, parameters: [] },
	{
		op: 'connect',
		label: 'Connections',
		create: () => ({ suggestions: true }),
		parameters: [createToggleParameter(['suggestions'], 'Suggestions', true)]
	},
	{
		op: 'bear',
		label: 'Structure',
		description: 'Frame carries loads through the lattice and the resolved body contacts.',
		create: () => ({ system: structuralSystems.ids[0] }),
		parameters: [createChoiceParameter(['system'], 'System', structuralSystems.ids)]
	},
	{ op: 'gravity', label: 'Gravity', create: () => undefined, parameters: [] },
	{
		op: 'grow-along-axis',
		label: 'Growth',
		create: () => ({
			steps: defaults.defaultGrowthSteps,
			branchStoreys: defaults.growthBranchStoreys
		}),
		parameters: [
			createNumberParameter(['steps'], 'Growth steps', {
				...growthStepRange,
				step: defaults.storeyStep,
				default: defaults.defaultGrowthSteps
			}),
			createNumberParameter(['branchStoreys'], 'Branch storeys', {
				...storeyRange,
				default: defaults.growthBranchStoreys
			})
		]
	},
	{ op: 'occupied-site', label: 'Occupied site', create: () => undefined, parameters: [] },
	{
		op: 'external-stair',
		requiresAddresses: true,
		label: 'External stair',
		create: () => ({ id: 'stair', figure: externalStairFigures[0], stops: [] }),
		parameters: [
			createChoiceParameter(['figure'], 'Figure', externalStairFigures),
			createNumberParameter(
				['widthM'],
				'Width',
				{
					min: defaults.stairControlMinM,
					max: defaults.stairControlMaxM,
					step: defaults.stairControlStepM,
					default: externalStair.externalStairWidthM
				},
				'm'
			),
			createToggleParameter(['plinth'], 'Plinth'),
			createToggleParameter(['rail'], 'Rail')
		]
	},
	{
		op: 'height-bands',
		requiresAddresses: true,
		label: 'Height bands',
		create: () => ({ bands: [] }),
		parameters: []
	},
	{
		op: 'core-dock',
		requiresAddresses: true,
		label: 'Core dock',
		create: () => ({ id: 'core', storeys: defaults.defaultStoreys, docks: [] }),
		parameters: [createNumberParameter(['storeys'], 'Core storeys', storeyRange)],
		subject: ({ id }) => text(id)
	},
	...bodyNodeSpecs,
	...physicalNodeSpecs,
	...organicNodeSpecs
] as const satisfies readonly NodeDescription[];
