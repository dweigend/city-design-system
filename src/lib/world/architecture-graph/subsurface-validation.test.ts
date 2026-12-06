import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../core/dataflow';
import { createArchitectureGraphEvaluator } from './index';

const volume = {
	address: 'yard',
	siteAddress: 'site',
	cells: ['cell'],
	datum: 'above',
	use: 'vacant',
	damage: 0,
	age: { buildPhase: 0, ageTicks: 0 },
	vacancy: { vacant: false, ticks: 0 },
	foundation: { kind: 'shallow', bearingStratum: 'humus', depthM: 0.5 },
	provenance: { material: 'stone', history: [] },
	owner: { ownerId: 'owner', ensembleId: 'site' },
	volumeM3: 1
};

test.each([
	['vacant', { vacancy: { vacant: 'false', ticks: 0 } }],
	['datum', { datum: 'sideways' }],
	['use', { use: 'industrial-ish' }],
	['foundation', { foundation: { ...volume.foundation, kind: 'floating' } }],
	['number', { volumeM3: '1' }]
] as const)('an imported %s value reports a structured passport failure', (_, edit) => {
	const doc = {
		format: 'dataflow/1',
		nodes: [
			{
				id: 'passport',
				op: 'volume-passport',
				params: { version: 'volume-passports/1', volumes: [{ ...volume, ...edit }] }
			}
		],
		edges: [],
		outputs: { passports: { node: 'passport', port: 'passports' } }
	};
	expect(
		createArchitectureGraphEvaluator().evaluateGraph(JSON.parse(JSON.stringify(doc)) as GraphDoc)
	).toMatchObject({
		ok: false,
		code: 'operation-error',
		nodeId: 'passport'
	});
});

test('an imported duplicate plant address is rejected even when the last plant is past the budget', () => {
	const plant = { id: 'duplicate', size: 2, position: [0, 0], archetype: 'tree' };
	const imported = JSON.parse(
		JSON.stringify({
			format: 'dataflow/1',
			nodes: [
				{
					id: 'site',
					op: 'subsurface-site',
					params: {
						version: 'subsurface/1',
						address: 'yard',
						terrain: { mode: 'flat', origin: [0, 0], datumZ: 0 }
					}
				},
				{
					id: 'plants',
					op: 'branching-vegetation',
					params: { version: 'organic-growth/1', budget: 1, frontier: [plant, plant] }
				}
			],
			edges: [
				{
					id: 'planting-site',
					from: { node: 'site', port: 'site' },
					to: { node: 'plants', port: 'site' }
				}
			],
			outputs: { plants: { node: 'plants', port: 'plants' } }
		})
	) as GraphDoc;
	expect(createArchitectureGraphEvaluator().evaluateGraph(imported)).toMatchObject({
		ok: false,
		code: 'operation-error',
		nodeId: 'plants',
		message: expect.stringMatching(/distinct/)
	});
});

const vacancy = { vacant: true, ticks: 0 };
const spring = { address: 'spring', position: [0, 0, -2] };

test.each([
	[
		'divide-tissue',
		'cells',
		{
			ratio: '0.5',
			frontier: [{ address: 'cell', bounds: { min: [0, 0, 0], max: [1, 1, 1] }, vacancy }]
		},
		/split ratio/
	],
	[
		'sprout-spiral',
		'sprouts',
		{ radiusM: '2', frontier: [{ address: 'core', core: [0, 0, 0], rank: 0 }] },
		/phyllotaxis/
	],
	[
		'forage-network',
		'links',
		{
			frontier: [{ ...spring, service: 'steam' }],
			sinks: [{ address: 'sink', position: [2, 0, -2], service: 'steam' }]
		},
		/forage service/
	],
	[
		'forage-network',
		'links',
		{ clearanceM: '0.1', frontier: [{ ...spring, service: 'root' }] },
		/forage clearance/
	],
	[
		'reach-for-light',
		'shoots',
		{ frontier: [{ ...spring, sunDirection: [0, 0, 1], exposure: '0.8', vacancy }] },
		/Exposure/
	],
	[
		'digest-and-fruit',
		'passports',
		{
			frontier: [
				{ address: 'fruit', kind: 'fruit', target: volume, material: 'stone', nutrientKg: '0.1' }
			]
		},
		/nutrient/
	],
	[
		'divide-tissue',
		'cells',
		{
			ratio: '0.5',
			frontier: [
				{
					address: 'occupied-cell',
					bounds: { min: [0, 0, 0], max: [4, 4, 3] },
					vacancy: { vacant: false, ticks: 0 }
				}
			]
		},
		/ratio/
	],
	[
		'forage-network',
		'links',
		{
			budget: 1,
			sinks: [{ address: 'sink', position: [4, 0, -2], service: 'water' }],
			frontier: [
				{ address: 'ok-source', position: [0, 0, -2], service: 'water' },
				{ address: 'beyond-budget', position: [1, 0, -2], service: 'steam' }
			]
		},
		/forage service/
	],
	[
		'sprout-spiral',
		'sprouts',
		{ frontier: [{ address: '   ', core: [0, 0, 0], rank: 0 }] },
		/named sprout address/
	],
	[
		'forage-network',
		'links',
		{
			sinks: [{ address: '   ', position: [4, 0, -2], service: 'water' }],
			frontier: [{ address: 'ok-source', position: [0, 0, -2], service: 'water' }]
		},
		/named forage address/
	]
] as const)(
	'imported %s data reports a structured validation failure',
	(op, port, edit, message) => {
		const imported = JSON.parse(
			JSON.stringify({
				format: 'dataflow/1',
				nodes: [{ id: 'organic', op, params: { version: 'organic-growth/1', budget: 1, ...edit } }],
				edges: [],
				outputs: { organic: { node: 'organic', port } }
			})
		) as GraphDoc;
		expect(createArchitectureGraphEvaluator().evaluateGraph(imported)).toMatchObject({
			ok: false,
			code: 'operation-error',
			nodeId: 'organic',
			message: expect.stringMatching(message)
		});
	}
);
