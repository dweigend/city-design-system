import type { Vec3 } from '../../core/geometry';
import type { AddressCell, FacePatch } from '../address-space';
import {
	createBandShell,
	createTensileSail,
	moduleOccupancy,
	readBodyFaces,
	readModuleBodies,
	type BandShellSpec,
	type BodyFace,
	type ModuleSite,
	type TensileSailSpec
} from './index';

function box(
	id: string,
	x: number,
	parcels: readonly string[],
	left: string | null,
	right: string | null
): AddressCell {
	const lower: Vec3[] = [
		[x, 0, 0],
		[x + 4, 0, 0],
		[x + 4, 4, 0],
		[x, 4, 0]
	];
	const points = [...lower, ...lower.map(([x, y]): Vec3 => [x, y, 3])];
	const faces = [
		[[3, 2, 1, 0], [0, 0, -1], null],
		[[4, 5, 6, 7], [0, 0, 1], null],
		[[0, 1, 5, 4], [0, -1, 0], null],
		[[1, 2, 6, 5], [1, 0, 0], right],
		[[2, 3, 7, 6], [0, 1, 0], null],
		[[3, 0, 4, 7], [-1, 0, 0], left]
	] as const;
	const joints = points.map((point) => point.join(','));
	return {
		id,
		bay: id,
		planCells: [id],
		parcels,
		level: 0,
		depth: 0,
		joints,
		groundJoints: joints.slice(0, 4),
		faces: faces.map(([indices, normal, across]): FacePatch => {
			const vertices = indices.map((index) => joints[index]);
			const [first, second, third, fourth] = vertices;
			return {
				id: vertices.toSorted().join('|'),
				vertices,
				loop: indices.map((index) => points[index]),
				normal,
				across,
				triangles: [
					[first, second, third],
					[first, third, fourth]
				],
				dockable: true
			};
		})
	};
}

export function fixture(rights: ModuleSite['rights'] = [['west', 'east']]): ModuleSite {
	const west = box('west', 0, ['west'], null, 'seam');
	const seam = box('seam', 4, ['west', 'east'], 'west', 'east');
	const east = box('east', 8, ['east'], 'seam', null);
	const foot = west.groundJoints[0];
	const upper = { ...west, id: 'upper', bay: 'upper', level: 1, groundJoints: [foot], faces: [] };
	const cells = [west, seam, east, upper];
	const cell = (id: string) => cells.find((cell) => cell.id === id);
	return {
		rights,
		lattice: { nodes: [{ id: foot, foundationFoot: true }] },
		space: {
			cells,
			cell,
			boundary: (id) => cell(id)?.faces ?? [],
			bayCells: (bay) => cells.filter((cell) => cell.bay === bay)
		}
	};
}

export function example() {
	const site = fixture();
	const layout = moduleOccupancy.applyOccupancy(
		site,
		new Map([
			['west', 'm1'],
			['seam', 'm1']
		])
	);
	return readModuleBodies(site, layout.occupancy);
}

/** Reads the resolved boundary loops of the fixed occupied module. */
export function bodyFacesExample(): BodyFace<'module' | 'pocket'>[] {
	return example().flatMap((body) =>
		readBodyFaces(body, { frame: 'world', slot: 'module', pocketSlot: 'pocket' })
	);
}

/** Four canopy corners with surveyed grips on two opposite edges. */
export const canopySurvey = {
	id: 'canopy',
	corners: [
		{ id: 'south-west', position: [-10, -4, 10] },
		{ id: 'south-east', position: [10, -4, 6] },
		{ id: 'north-east', position: [10, 4, 10] },
		{ id: 'north-west', position: [-10, 4, 6] }
	],
	edgeGrips: [
		{ id: 'south-edge', position: [0, -4, 6.4] },
		undefined,
		{ id: 'north-edge', position: [0, 4, 6.4] },
		undefined
	]
} as const satisfies TensileSailSpec;

/** Three frontage bays spanning a return. */
export const frontageSurvey = {
	id: 'frontage',
	grips: [
		{ id: 'west', position: [-10, -4, 2.5] },
		{ id: 'south', position: [-3, -4, 2.5] },
		{ id: 'east', position: [4, -4, 2.5] },
		{ id: 'return', position: [10, -3, 2.5] }
	],
	bandCount: 3,
	bandHeightM: 0.58,
	pitchM: 1.25
} as const satisfies BandShellSpec;

/** Spans three bays across a return and four noncoplanar canopy corners. */
export function surveyedShellExample() {
	return { bands: createBandShell(frontageSurvey), patch: createTensileSail(canopySurvey) };
}
