import { expect, test } from 'bun:test';
import { columnRoof, levelHeight } from '../../domain/city-volume';
import { createMovementNetwork } from '../../domain/movement-network';
import { railConstraints } from '../../domain/transit-line';
import { citySiteParams, readCityParcels } from '../city-site';
import { required } from '../../core/invariant';
import { columnClearance } from './clearance';
import { cityMovementExample } from './example';
import {
	createCityRailSurvey,
	readCityCrossingHeads,
	readCityMovement,
	readCityRail
} from './index';

const surveyTimeoutMs = 20_000;

for (const [variant, certifiedCrossing] of [
	['square', false],
	['hex', true],
	['organic', true],
	['voronoi', true],
	['triangle', true],
	['bands', true],
	['contour', false]
] as const) {
	test(
		variant + ' routes at-grade neighborhoods, bridges and supported station access',
		() => {
			const { site, layout, network, heads, rail, columns, portalNodeIds } =
				cityMovementExample(variant);
			const components = network.readComponents();
			const plan = readCityParcels(site, layout);
			const laneById = new Map(plan.lanes.map((lane) => [lane.id, lane]));
			const reservedEdges = network.edges.filter(({ lane }) => lane);
			const laneByBlock = Map.groupBy(
				plan.lanes.flatMap((lane) => lane.blockIds.map((block) => ({ lane, block }))),
				({ block }) => block
			);
			const cellComponents = new Map<string, string>();
			for (const block of plan.blocks) {
				const labels = new Set(
					(laneByBlock.get(block.id) ?? []).flatMap(({ lane }) =>
						lane.nodeIds.map((id) => components.get('ground/' + id))
					)
				);
				expect(labels.size).toBe(1);
				const [label] = labels;
				expect(label).toBeDefined();
				if (label) for (const cell of block.memberCellIds) cellComponents.set(cell, label);
			}
			for (const { id, neighbors } of layout.grid.cells)
				for (const neighbor of neighbors)
					if (neighbor && cellComponents.has(neighbor))
						expect(cellComponents.get(neighbor)).toBe(cellComponents.get(id));

			const sourceLane = (id: string) => (JSON.parse(id.slice('lane/'.length)) as string[])[0];
			expect(new Set(reservedEdges.map(({ id }) => sourceLane(id))).size).toBe(plan.lanes.length);
			for (const edge of reservedEdges) {
				const id = sourceLane(edge.id);
				const lane = laneById.get(id);
				if (!lane) throw new Error('Missing parcel lane ' + id);
				expect(edge.lane).toEqual({
					widthM: lane.widthM,
					hierarchy: lane.hierarchy,
					surface: lane.surface
				});
				if (lane.surface === 'stairs') expect(edge.cost).toBeGreaterThan(edge.lengthM);
				else if (lane.hierarchy.some((role) => role === 'main' || role === 'promenade'))
					expect(edge.cost).toBeLessThan(edge.lengthM);
				else expect(edge.cost).toBe(edge.lengthM);
			}
			expect(portalNodeIds.size).toBe(plan.portals.length);
			for (const portal of plan.portals) {
				const id = portalNodeIds.get(portal.id);
				if (!id) throw new Error('Missing graph node for portal ' + portal.id);
				const endpoint = network.readNode(id);
				const [[a, b], [x, y]] = portal.points;
				expect(endpoint?.position[0]).toBeCloseTo((a + x) / 2);
				expect(endpoint?.position[1]).toBeCloseTo((b + y) / 2);
				expect(components.get(id)).toBe(
					components.get('ground/' + laneById.get(portal.laneId)?.nodeIds[0])
				);
			}
			expect(heads).toHaveLength(2);
			const ends = heads.map((id) => 'ground/' + id);
			const route = network.readRoute(ends[0], ends[1]);
			// The square and contour fixtures retain plan crossings whose deck clearances
			// cannot be certified. Their landings remain addressed without a cross-bank link.
			expect(route?.edges.some(({ kind }) => kind === 'bridge') ?? false).toBe(certifiedCrossing);
			for (const edge of network.edges.filter(({ kind }) => kind === 'station-dock')) {
				expect(edge.id.startsWith('dock/')).toBe(true);
				expect(edge.supports).toHaveLength(1);
				expect(edge.supports?.map(({ top }) => top)).toEqual([edge.points[0]]);
				for (const { base, top } of edge.supports ?? []) {
					expect(site.valley.readGround(base[0], base[1]).cover).toBe('dry');
					expect(top[2]).toBeGreaterThan(base[2]);
					expect(plan.parcels.some(({ outline }) => insideOutline(base[0], base[1], outline))).toBe(
						false
					);
				}
				checkColumns(edge.points, columns, layout.datumZ);
			}
			expect(rail?.stations).toHaveLength(2);
			expect(rail?.wetRuns).toBe(0);
			expect(rail?.gradeRatio).toBeLessThanOrEqual(railConstraints.maximumGradeRatio);
			expect(rail?.minimumRadiusM).toBeGreaterThanOrEqual(railConstraints.minimumRadiusM);
			const planIds = new Set(
				[...layout.plan.vertices, ...layout.grid.vertices].map(({ id }) => id)
			);
			for (const { base, top, anchorId } of rail?.piers ?? []) {
				expect(site.valley.readGround(base[0], base[1]).cover).toBe('dry');
				expect(top[2]).toBeGreaterThan(base[2]);
				if (anchorId) expect(planIds.has(anchorId)).toBe(true);
			}
			for (const station of rail?.stations ?? []) {
				const id = 'station/' + station.id;
				expect(network.readNode(id)?.position).toEqual(station.position);
				const dock = network.readRoute(station.approachId, id);
				expect(dock?.edges.every(({ kind }) => kind === 'stair' || kind === 'station-dock')).toBe(
					true
				);
			}
		},
		surveyTimeoutMs
	);
}

function checkColumns(
	points: readonly (readonly [number, number, number])[],
	columns: ReturnType<typeof cityMovementExample>['columns'],
	datumZ: number,
	levelHeightM = levelHeight
) {
	const z = points[0][2];
	for (const column of columns) {
		if (columnRoof(column, datumZ, levelHeightM) < z) continue;
		const outline = column.corners.map(({ position: [x, y] }) => [x, y] as const);
		for (let i = 1; i < points.length; i++) {
			const a = points[i - 1];
			const b = points[i];
			const samples = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
			for (let j = 0; j <= samples; j++) {
				const x = a[0] + ((b[0] - a[0]) * j) / samples;
				const y = a[1] + ((b[1] - a[1]) * j) / samples;
				if (insideOutline(x, y, outline))
					throw new Error('Deck intersects taller column ' + column.planCellId);
			}
		}
	}
}

function insideOutline(x: number, y: number, outline: readonly (readonly [number, number])[]) {
	let inside = false;
	for (const [i, [px, py]] of outline.entries()) {
		const [qx, qy] = outline[(i + 1) % outline.length];
		if (py > y !== qy > y && x < px + ((qx - px) * (y - py)) / (qy - py)) inside = !inside;
	}
	return inside;
}

test(
	'the valley guideway keeps its bearings on dry ground at relief 0.5',
	() => {
		const { rail, site } = cityMovementExample('organic', citySiteParams.citySize.default, 0.5);
		expect(rail?.lengthM).toBe(8000);
		expect(rail?.stations).toHaveLength(2);
		for (const { base } of rail?.piers ?? [])
			expect(site.valley.readGround(base[0], base[1]).cover).toBe('dry');
	},
	surveyTimeoutMs
);

async function sha256Hex(value: unknown) {
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(JSON.stringify(value))
	);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

test(
	'the shared valley survey docks the two named stations to the default town grid',
	async () => {
		const { site, layout, columns } = cityMovementExample();
		const heads = readCityCrossingHeads(layout);
		expect(heads).toEqual(['base/-1,2', 'edge/base/-1,2|base/0,1']);
		const survey = createCityRailSurvey(site, layout, heads);
		const rail = required(readCityRail(site, layout, columns, survey), 'valley rail');
		expect(rail.stations.map(({ id }) => id)).toEqual(['upstream', 'downstream']);

		const movement = readCityMovement(site, layout, columns, rail);
		const { network, portalNodeIds } = movement;
		const portals = [...portalNodeIds.entries()];
		const edges = network.edges.map(({ id, kind, lengthM, cost }) => ({ id, kind, lengthM, cost }));
		expect(portals).toHaveLength(2213);
		expect(edges).toHaveLength(5235);
		const primary = required(layout.selectedCrossings[0], 'primary plan crossing');
		expect(network.edges.some(({ id }) => id === 'bridge/' + primary.id)).toBe(false);
		expect(await sha256Hex(portals)).toBe(
			'dd81f208fb7dc512576ee5a411c8070240f42a79dc835f7da3d6d074249c096f'
		);
		expect(await sha256Hex(edges)).toBe(
			'f43ae30f71db4ce7b62bca99c0d1b023e591e6692d5fae48c7b236a326680558'
		);

		for (const [index, expectedApproach] of [
			'ground/edge/base/-2,-1|base/-3,0',
			'ground/edge/base/3,1|base/4,0'
		].entries()) {
			const station = rail.stations[index];
			const platformId = 'station/' + station.id;
			expect(station.approachId).toBe(expectedApproach);
			expect(network.readNode(platformId)?.position).toEqual(station.position);
			const dockRoute = network.readRoute(station.approachId, platformId);
			expect(dockRoute?.edges.map(({ id }) => id)).toEqual([
				`station-stair/${station.id}`,
				`dock/${station.id}`
			]);
		}

		const sampleRoute = network.readRoute(portals[0][1], 'station/upstream');
		expect(
			await sha256Hex({
				edges: sampleRoute?.edges.map(({ id }) => id),
				lengthM: sampleRoute?.lengthM
			})
		).toBe('3a480dd11dcb67868cd7dc8e751f0444386cf359752301a72069ca7dc6784b62');

		const station = rail.stations[0];
		const disconnected = createMovementNetwork(
			network.nodes,
			network.edges.filter(({ id }) => id !== 'dock/upstream')
		);
		expect(disconnected.readRoute(station.approachId, 'station/upstream')).toBeUndefined();
		expect(disconnected.readRoute(portals[0][1], 'station/upstream')).toBeUndefined();
	},
	surveyTimeoutMs
);

test(
	'rejects invalid valley terrain at the midpoint of a rail survey span',
	() => {
		const { site, layout } = cityMovementExample();
		const survey = createCityRailSurvey(
			{
				...site,
				sampleGround: (x) => ({
					height: 0,
					waterKind: 'river',
					waterHeight: x === 4 ? -Infinity : 1,
					waterClearance: -1
				})
			},
			layout,
			[]
		);
		expect(() => survey.readSpanUpperM([0, 0], [8, 0])).toThrow(RangeError);
	},
	surveyTimeoutMs
);

test(
	'station access stairs clear parcel interiors and columns',
	() => {
		const { network, columns, layout, site } = cityMovementExample('organic');
		expect(network.edges.some(({ kind }) => kind === 'stair')).toBe(true);
		const plan = readCityParcels(site, layout);
		for (const edge of network.edges.filter(({ kind }) => kind === 'stair')) {
			for (let i = 1; i < edge.points.length; i++) {
				const a = edge.points[i - 1];
				const b = edge.points[i];
				const probes = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4));
				for (let j = 1; j < probes; j++) {
					const t = j / probes;
					const p = [
						a[0] + (b[0] - a[0]) * t,
						a[1] + (b[1] - a[1]) * t,
						a[2] + (b[2] - a[2]) * t
					] as const;
					expect(site.sampleGround(p[0], p[1]).waterKind).toBeNull();
					expect(plan.parcels.some(({ outline }) => insideOutline(p[0], p[1], outline))).toBe(
						false
					);
					checkColumns([p, [p[0] + 1e-7, p[1], p[2]]], columns, layout.datumZ);
				}
			}
		}
	},
	surveyTimeoutMs
);

test(
	'ground-only movement publishes no elevated links',
	() => {
		const { network, heads } = cityMovementExample('organic', 1800, 0, false);
		expect(heads).toEqual([]);
		expect(network.edges.some(({ kind }) => kind === 'lane')).toBe(true);
		expect(
			network.edges.some(({ id }) => id.startsWith('upper/') || id.startsWith('walkway/'))
		).toBe(false);
	},
	surveyTimeoutMs
);

test(
	'uses site spacing for column clearance and station levels',
	() => {
		const levelHeightM = 15.7;
		const { layout, columns, heads, network, rail } = cityMovementExample(
			'organic',
			undefined,
			undefined,
			true,
			{ levelHeightM }
		);
		const { datumZ } = layout;
		const headColumns = columns.filter(({ corners }) =>
			corners.some(({ id }) => heads.includes(id))
		);
		expect(headColumns.length).toBeGreaterThan(0);
		for (const station of required(rail, 'custom-spacing rail').stations) {
			const level = (station.position[2] - datumZ) / levelHeightM;
			expect(level).toBeCloseTo(Math.round(level));
			expect(network.readNode('station/' + station.id)?.level).toBe(Math.round(level));
		}

		const column = headColumns[0];
		const [a, b] = column.corners.map(({ position }) => position);
		const oldRoof = columnRoof(column, datumZ);
		const roof = columnRoof(column, datumZ, levelHeightM);
		expect(roof).toBeGreaterThan(oldRoof);
		const inBetween = (oldRoof + roof) / 2;
		expect(columnClearance([column], datumZ, levelHeight)(inBetween, 0, 0)(a, b)).toBe(true);
		expect(columnClearance([column], datumZ, levelHeightM)(inBetween, 0, 0)(a, b)).toBe(false);
	},
	surveyTimeoutMs
);
