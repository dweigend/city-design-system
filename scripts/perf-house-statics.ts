import { createHash } from 'node:crypto';
import { required } from '../src/lib/core/invariant';
import { parcelEdgeId } from '../src/lib/domain/cell-space';
import {
	bodyPlacementDefaults,
	fitModuleBody,
	readModuleBodies,
	type Occupancy
} from '../src/lib/domain/module-body';
import {
	buildTiedTrussExample,
	createFrameBayObject,
	createSupportedFrame,
	portalExample,
	runGravity
} from '../src/lib/domain/structure';
import type { AddressLatticeVariant } from '../src/lib/domain/city-volume';
import { readLoadPath } from '../src/lib/world/architecture-structure';
import { createArchitectureSite, type PlanInput } from '../src/lib/world/architecture-site';
import { requireHeavySlot } from './perf/host';

requireHeavySlot();

function fixtureSite(plan: PlanInput, variant: AddressLatticeVariant) {
	const site = createArchitectureSite(plan, variant, { datumZ: 0, levelHeightM: 3 });
	if (!site.ok) throw new RangeError(site.message);
	return { ...site.value, rights: [] };
}

const squarePlan: PlanInput = {
	kind: 'carrier',
	grid: {
		variant: 'square',
		seed: 1,
		parameters: { cellSize: 5 },
		site: { origin: [0, 0], bearing: 0, length: 20, width: 20 },
		heightAt: () => 0
	},
	levels: 2
};

const antiprismPlan: PlanInput = {
	kind: 'subgrid',
	variant: 'frontage-strip',
	parcels: [
		{
			id: 'west',
			corners: [
				{ id: 'front-west', position: [0, 0] },
				{ id: 'front-east', position: [12, 0] },
				{ id: 'rear-east', position: [12, 18] },
				{ id: 'rear-west', position: [0, 18] }
			],
			frontage: [parcelEdgeId('front-west', 'front-east')],
			baseZ: 0,
			storeyCount: 4,
			storeyHeightM: 3
		}
	]
};

function structureSite(site: ReturnType<typeof fixtureSite>, occupancy: Occupancy) {
	return { site, occupancy, bodies: readModuleBodies(site, occupancy) };
}

const boxSite = fixtureSite(squarePlan, 'box');
const groundCell = boxSite.space.cells[0];
const upperCell = required(
	boxSite.space.cells.find(
		({ level, planCells }) => level === 1 && planCells[0] === groundCell.planCells[0]
	),
	'upper cell'
);
const stacked = structureSite(
	boxSite,
	new Map([
		[groundCell.id, 'lower'],
		[upperCell.id, 'upper']
	])
);
const floating = structureSite(boxSite, new Map([[upperCell.id, 'upper']]));
const antiprism = structureSite(
	fixtureSite(antiprismPlan, 'antiprism'),
	new Map([['west/strip/[1,0]/level/2/cell', 'upper']])
);
const treeSite = fixtureSite(squarePlan, 'tree');
const foot = required(
	treeSite.lattice.nodes.find(({ foundationFoot }) => foundationFoot),
	'tree foot'
);
const [cap, dished] = treeSite.space.cells.filter(({ joints }) => joints.includes(foot.id));
const founded = structureSite(
	treeSite,
	new Map([
		[cap.id, 'cap'],
		[dished.id, 'upper']
	])
);

const houses = {
	stackedStack: () => readLoadPath('stack', stacked, []),
	stackedFrame: () => readLoadPath('frame', stacked, []),
	floatingStack: () => readLoadPath('stack', floating, []),
	floatingFrame: () => readLoadPath('frame', floating, []),
	antiprismFrame: () => readLoadPath('frame', antiprism, []),
	treeStack: () => readLoadPath('stack', founded, [])
};
const portal = portalExample();
const truss = buildTiedTrussExample();
const supported = createSupportedFrame({
	id: 'stock-span',
	start: [0, 0],
	end: [20, 0],
	stations: [{ id: 'middle', offsetM: 10 }],
	widthM: 4,
	deckZ: 8,
	roofs: [
		{
			id: 'roof',
			hostId: 'west',
			outline: [
				[-4, -4],
				[4, -4],
				[4, 4],
				[-4, 4]
			],
			roofZ: 5,
			foundationZ: -1
		},
		{
			id: 'roof',
			hostId: 'east',
			outline: [
				[16, -4],
				[24, -4],
				[24, 4],
				[16, 4]
			],
			roofZ: 6,
			foundationZ: -1
		}
	],
	groundAt: ([east, north]) => east / 20 + north / 10
});
const fixtures = {
	...houses,
	standalone: () => ({
		frame: createFrameBayObject('portal', portal.graph),
		oneMember: createFrameBayObject('one-member', portal.graph, {
			memberIds: [portal.graph.members[0].id]
		})
	}),
	supported: () => supported,
	portal: () => runGravity(portal.graph, portal.loads),
	tiedTruss: () => truss.analyze(truss.loads)
};

for (const [name, run] of Object.entries(fixtures)) {
	const json = JSON.stringify(run(), (_, value) =>
		value instanceof Set || value instanceof Map ? [...value] : value
	);
	console.log('hash', name, createHash('sha256').update(json).digest('hex'));
}

const fitted = {
	...stacked,
	bodies: stacked.bodies.map((body) =>
		fitModuleBody(body, {
			...bodyPlacementDefaults,
			body: body.id,
			fill: [0.7, 0.8, 1]
		})
	)
};
const timedHouses = {
	...houses,
	fittedFrame: () => readLoadPath('frame', fitted, [], [{ body: 'upper', forceKN: 12 }])
};
const iterations = 2000;
const warmups = 2;
const measured = 5;
for (const [name, run] of Object.entries(timedHouses)) {
	const samples = [];
	for (let batch = 0; batch < warmups + measured; batch++) {
		const start = performance.now();
		for (let iteration = 0; iteration < iterations; iteration++) run();
		if (batch >= warmups) samples.push((performance.now() - start) / iterations);
	}
	samples.sort((left, right) => left - right);
	console.log('ms/house', name, JSON.stringify({ median: samples[2], p95: samples[4], samples }));
}
