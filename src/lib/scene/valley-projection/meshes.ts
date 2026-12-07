import { defaults } from '../../../config/valley-projection';
import { sedimentSlots, type createSedimentProfile } from '../../domain/valley';
import type { TerrainField } from '../surface';
import type { ReachFrame } from './frame';

type MeshFrame = Omit<ReachFrame, 'sample'> & {
	sample: (x: number, y: number) => { height: number; water: number };
};
import { sectionCutsByStation } from './sections';
import { time, type RecordTiming } from './timing';
import { skirt } from './skirt';
import { slopeSpacing } from './spacing';
import { mesh, waterSections, waterSurface, type Mesh, type SectionPoint } from './water';

type Water = ReturnType<typeof waterSurface>;
type SedimentProfile = ReturnType<typeof createSedimentProfile>;

function section(
	frame: MeshFrame,
	x: number,
	scale: number,
	field: TerrainField,
	count: number,
	crossings: ReturnType<typeof sectionCutsByStation>[number]
) {
	const half = field.depth / 2;
	const regular = [-half, ...slopeSpacing(field, x, -half, half, count)];
	const points: SectionPoint[] = [];
	for (const y of regular) {
		if (crossings.some(({ across }) => Math.abs(y - across) < defaults.valleyBankCrossingMergeM))
			continue;
		const { height, water } = frame.sample(x, y);
		const index = crossings.findIndex(({ across }) => across >= y);
		const next = crossings[index];
		const previous = crossings[index - 1];
		if (next && previous && previous.bankSide !== 1) {
			const t = (y - previous.across) / (next.across - previous.across);
			const surface = previous.water + (next.water - previous.water) * t;
			points.push({
				x,
				y,
				z: Math.min(height * scale, surface - defaults.valleySubmergedGroundGapM * scale),
				water: surface,
				bankSide: /* Exact arithmetic: sample is not a bank endpoint. */ 0
			});
		} else {
			points.push({
				x,
				y,
				z: height * scale,
				water: water * scale,
				bankSide: /* Exact arithmetic: sample is not a bank endpoint. */ 0
			});
		}
	}
	for (const { across, water, bank, bankSide } of crossings) {
		const y = Math.min(half, Math.max(-half, across));
		const { height } = frame.sample(x, y);
		const edge = Math.abs(y) === half || Math.abs(x) === field.width / 2;
		points.push({
			x,
			y,
			water,
			bankSide,
			z: bank && !edge ? water : Math.min(water, height * scale)
		});
	}
	points.sort((a, b) => a.y - b.y);
	return points;
}

type Row = readonly SectionPoint[];

function banks(row: Row) {
	const spans: { a: number; b: number; middle: number }[] = [];
	let start = 0;
	for (let i = 0; i < row.length; i++) {
		if (row[i].bankSide < 0) start = i;
		if (row[i].bankSide > 0) spans.push({ a: start, b: i, middle: (row[start].y + row[i].y) / 2 });
	}
	return spans;
}

function matchBanks(left: Row, right: Row) {
	const anchors: [number, number][] = [];
	const a = banks(left);
	const b = banks(right);
	const reach =
		defaults.valleyJoinSpanFactor * (right[0].x - left[0].x) + defaults.valleyJoinSpanPaddingM;
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		const delta = a[i].middle - b[j].middle;
		if (delta < -reach) i++;
		else if (delta > reach) j++;
		else {
			anchors.push([a[i].a, b[j].a], [a[i].b, b[j].b]);
			i++;
			j++;
		}
	}
	anchors.push([left.length - 1, right.length - 1]);
	return anchors;
}

function join(ground: Mesh, left: Row, right: Row, start: number) {
	const middle = start + left.length;
	let a = 0;
	let b = 0;
	for (const [endA, endB] of matchBanks(left, right)) {
		const beginA = left[a].y;
		const beginB = right[b].y;
		const rangeA = left[endA].y - beginA || 1;
		const rangeB = right[endB].y - beginB || 1;
		while (a < endA || b < endB) {
			const nextA = a < endA ? (left[a + 1].y - beginA) / rangeA : Infinity;
			const nextB = b < endB ? (right[b + 1].y - beginB) / rangeB : Infinity;
			if (nextA <= nextB) {
				ground.indices.push(start + a, middle + b, start + a + 1);
				a++;
			} else {
				ground.indices.push(start + a, middle + b, middle + b + 1);
				b++;
			}
		}
	}
}

function groundMesh(rows: readonly (readonly SectionPoint[])[]) {
	const result = mesh();
	let offset = 0;
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		for (const { x, y, z } of row) result.positions.push(x, y, z);
		if (i + 1 < rows.length) join(result, row, rows[i + 1], offset);
		offset += row.length;
	}
	return result;
}

function stations(
	frame: MeshFrame,
	field: TerrainField,
	count: number,
	polygons: Water['polygons']
) {
	const step = frame.length / count;
	const regular = Array.from({ length: count + 1 }, (_, i) => i * step - frame.length / 2);
	const edgeCrossings = polygons.flatMap((polygon) =>
		polygon
			.filter(
				([, y]) => Math.abs(Math.abs(y) - field.depth / 2) < defaults.valleyBoundaryVertexToleranceM
			)
			.map(([x]) => x)
	);
	return [...regular, ...edgeCrossings]
		.sort((a, b) => a - b)
		.filter(
			(x, i, xs) =>
				i === 0 ||
				i === xs.length - 1 ||
				(x - xs[i - 1] > defaults.valleyRowMergeSpacingM &&
					xs[i + 1] - x > defaults.valleyRowMergeSpacingM)
		);
}

function divisionLimit(
	budget: number,
	rowSpans: number,
	sideTrianglesPerEdge: number,
	extraTriangles: number
) {
	// Each additional division adds two triangles per ground span and one edge at each end.
	return Math.floor(
		(budget - rowSpans * 2 * sideTrianglesPerEdge - extraTriangles) /
			(2 * (rowSpans + sideTrianglesPerEdge))
	);
}

function layeredLateralLimit(
	rowSpans: number,
	cuts: ReturnType<typeof sectionCutsByStation>,
	budget: number
) {
	const endCuts = cuts[0].length + cuts[cuts.length - 1].length;
	const cutCount = cuts.reduce((total, row) => total + row.length, 0);
	// Each interior cut can add one triangle on either side of its row.
	const cutTriangles = cutCount * 2 - endCuts;
	const trianglesPerEdge =
		/* Exact arithmetic: a base triangle and two water triangles also fit each edge. */ 3 +
		sedimentSlots.length * 2;
	return divisionLimit(
		budget,
		rowSpans,
		trianglesPerEdge,
		cutTriangles + endCuts * trianglesPerEdge
	);
}

export function terrainMeshes(
	frame: MeshFrame,
	scale: number,
	field: TerrainField,
	water: Water,
	budget: number,
	onTiming?: RecordTiming,
	sediments?: SedimentProfile,
	depthM: number = defaults.valleySkirtDepthM
) {
	const count = Math.max(
		defaults.valleyAcrossMinSegments,
		Math.min(
			defaults.valleyAcrossMaxSegments,
			Math.ceil(field.width / defaults.valleyAcrossTargetStepM)
		)
	);
	const { xs, cuts } = time(onTiming, 'sectionCuts', () => {
		const xs = stations(frame, field, count, water.polygons);
		return { xs, cuts: sectionCutsByStation(water.polygons, xs) };
	});
	const dryBudget = budget - water.surface.indices.length / 3;
	// Two triangles for each added strip along a side edge.
	const addedSideTrianglesPerEdge = sediments ? 2 * (sedimentSlots.length - 1) : 0;
	const regularLateral = Math.max(
		defaults.valleyAlongMinSegments,
		Math.min(
			defaults.valleyAlongMaxSegments,
			divisionLimit(
				dryBudget,
				count,
				addedSideTrianglesPerEdge,
				defaults.valleyMeshReserveTriangles
			) - defaults.valleyAlongReserveRows
		)
	);
	// A water-heavy window can spend part of the regular grid's minimum on shoreline samples.
	const lateral = sediments
		? Math.max(1, Math.min(regularLateral, layeredLateralLimit(xs.length - 1, cuts, dryBudget)))
		: regularLateral;
	const { ground, rows } = time(onTiming, 'groundMesh', () => {
		const rows = xs.map((x, i) => section(frame, x, scale, field, lateral, cuts[i]));
		return { rows, ground: groundMesh(rows) };
	});
	return time(onTiming, 'earthSides', () =>
		earthSides(rows, ground, water, frame, scale, depthM, sediments)
	);
}

function earthSides(
	rows: readonly Row[],
	ground: Mesh,
	water: Water,
	frame: MeshFrame,
	scale: number,
	depthM: number,
	sediments?: SedimentProfile
) {
	const sides = [
		rows.map((row) => row[0]),
		rows[rows.length - 1],
		rows.map((row) => row[row.length - 1]).reverse(),
		[...rows[0]].reverse()
	];
	let lowest = Infinity;
	for (const row of rows) for (const { z } of row) lowest = Math.min(lowest, z);
	const bottom = lowest - depthM * scale;
	const readContacts = sediments
		? ({ x, y, z }: Pick<SectionPoint, 'x' | 'y' | 'z'>) =>
				sediments(...frame.toWorld(x, y), depthM + (z - lowest) / scale, depthM).map(
					(heightM) => bottom + heightM * scale
				)
		: undefined;
	const slots = sediments ? sedimentSlots : sedimentSlots.slice(0, 1);
	const parts: { id: string; slot: string; shape: Mesh }[] = [
		{ id: 'ground', slot: 'ground', shape: ground },
		...skirt(sides, bottom, slots, readContacts)
	];
	if (water.surface.indices.length)
		parts.push({ id: 'river', slot: 'water', shape: water.surface });
	const cut = waterSections(sides);
	if (cut.indices.length) parts.push({ id: 'river-cut', slot: 'water-section', shape: cut });
	return parts;
}
