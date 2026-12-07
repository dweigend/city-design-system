import { defaults } from '../../../config/organic-growth';
import { terrainModes } from '../../domain/subsurface';
import {
	createChoiceParameter,
	createNumberParameter,
	type NodeDescription
} from './parameter-fields';

const origin = /* Exact arithmetic: blank graph node begins at world origin. */ [0, 0, 0] as const;

const budget = createNumberParameter(
	['budget'],
	'Work budget',
	{
		min: /* Exact arithmetic: zero work is a dry run. */ 0,
		max: defaults.organicBudgetMaximum,
		step: /* Exact arithmetic: work advances one frontier item at a time. */ 1,
		default: defaults.organicBudget
	},
	'steps'
);

function organicNode(op: string, label: string): NodeDescription {
	return {
		op,
		label,
		create: () => ({ version: 'organic-growth/1', budget: defaults.organicBudget, frontier: [] }),
		parameters: [budget]
	};
}

export const organicNodeSpecs = [
	{
		op: 'subsurface-site',
		label: 'Subsurface site',
		create: () => ({
			version: 'subsurface/1',
			address: 'site',
			terrain: {
				mode: 'flat',
				origin: [origin[0], origin[1]],
				datumZ: origin[2],
				grade: defaults.organicTerrainGrade
			}
		}),
		parameters: [createChoiceParameter(['terrain', 'mode'], 'Terrain', terrainModes)]
	},
	{
		op: 'volume-passport',
		label: 'Volume passports',
		create: () => ({ version: 'volume-passports/1' }),
		parameters: []
	},
	organicNode('root-down', 'Root down'),
	organicNode('divide-tissue', 'Divide tissue'),
	organicNode('sprout-spiral', 'Sprout spiral'),
	organicNode('reach-for-light', 'Reach for light'),
	organicNode('forage-network', 'Forage network'),
	organicNode('digest-and-fruit', 'Digest and fruit'),
	organicNode('branching-vegetation', 'Branching vegetation'),
	organicNode('surface-colonization', 'Surface colonization')
] as const satisfies readonly NodeDescription[];
