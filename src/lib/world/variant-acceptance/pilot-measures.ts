import { bounds, displacement, distance, scaled, size, sum, type Vec3 } from '../../core/geometry';
import { defaults } from '../../../config/variant-acceptance';
import type { AcceptanceFailure } from './types';
import { failed, near, type Measurements } from './context';
import { spacing } from './metrics';

function bodyExtents({ bodyFaces }: Measurements) {
	return new Map(
		[...bodyFaces].map(([id, faces]) => [id, bounds(faces.flatMap(({ outerM }) => outerM))])
	);
}

function readBodyRepetition(context: Measurements) {
	const extents = bodyExtents(context);
	return (context.input.repeatingBodies ?? []).flatMap(({ id, bodies, stepM }) => {
		const centers = bodies.map((body) => {
			const extent = extents.get(body);
			return (
				extent && scaled(sum(extent.min, extent.max), /* Exact arithmetic: midpoint factor. */ 0.5)
			);
		});
		const [first] = centers;
		const matches = (center: Vec3 | undefined, i: number) =>
			first &&
			center &&
			near(
				distance(displacement(first, center), scaled(stepM, i)),
				/* Exact arithmetic: Matching centres have zero distance. */ 0
			);
		return centers.every(matches)
			? []
			: [failed('L4', [id], 'Physical array misses its authored pitch or a member')];
	});
}

function readStockMisfits(context: Measurements) {
	const extents = bodyExtents(context);
	return (context.input.dimensionStock ?? []).flatMap(({ body, axis, spanM }) => {
		const extent = extents.get(body);
		const span = extent && size(extent)[axis];
		return span !== undefined && near(span, spanM)
			? []
			: [failed('L8', [body], 'Measured section departs from its registered dimension', span)];
	});
}

/** L4 grades only declared repeating groups. L8 counts resolved distinct dimensions. */
export function readPilotMeasures(context: Measurements, failures: readonly AcceptanceFailure[]) {
	const measured = new Map(spacing(context).map((row) => [row.group, row]));
	const openingRepetition = (context.input.repeatingGroups ?? []).flatMap((group) => {
		const id = typeof group === 'string' ? group : group.id;
		const row = measured.get(id);
		if (!row || (typeof group !== 'string' && row.count !== group.openings.length))
			return [failed('L4', [id], 'Declared repetition group is missing openings')];
		const spread = Math.max(row.spacingSpreadM, row.alignmentSpreadM);
		return spread > defaults.geometryToleranceM
			? [failed('L4', [id], 'Opening group does not repeat on one pitched axis', spread)]
			: [];
	});
	const repetition = [...openingRepetition, ...readBodyRepetition(context)];
	const stockMisfits = readStockMisfits(context);
	const hardRules = new Set(['L2', 'L6', 'L7']);
	const softRules = new Set(['L1', 'L3', 'L4', 'L5']);
	const all = [...failures, ...repetition];
	const dimensions = [
		...context.bodyFaces.values(),
		...context.openings.map(({ rimM }) => [{ outerM: rimM }])
	].flatMap((group) => {
		const extent = bounds(group.flatMap(({ outerM }) => outerM));
		return extent
			? size(extent).map((dimension) => Math.round(dimension / defaults.geometryToleranceM))
			: [];
	});
	return {
		repetition,
		stockMisfits,
		hardMisfits: all.filter(({ rule }) => hardRules.has(rule)).length,
		softMisfits: all.filter(({ rule }) => softRules.has(rule)).length,
		distinctDimensions: new Set(dimensions.filter((dimension) => dimension > 0)).size
	};
}
