import { defaults } from '../../../config/variant-acceptance';
import { isSimpleRing, type Vec2 } from '../../core/geometry';
import { faceKey, failed, near, type Measurements } from './context';
import { edges, insideOrOn, regionGap, section, segmentGap } from './measurement-geometry';

type Opening = Measurements['openings'][number];
type Plane = NonNullable<Opening['plane']>;
const tolerance = defaults.geometryToleranceM;
const minimum = defaults.openingEdgeMarginM - tolerance;

function edgeMargins(
	opening: Opening,
	plane: Plane,
	host: NonNullable<Opening['hostBoundary']>,
	landed: boolean
) {
	const { id, rimM } = opening;
	const outline = host.map(plane.project);
	const rim = rimM.map(plane.project);
	const floor = Math.min(...rimM.map((point) => point[2]));
	const failures = edges(outline).flatMap(([a, b], index) => {
		const [from, to] = edges(host)[index];
		if (landed && near(from[2], floor) && near(to[2], floor)) return [];
		const clearance = Math.min(...edges(rim).map(([c, d]) => segmentGap(a, b, c, d)));
		return clearance >= minimum
			? []
			: [
					failed(
						'L2',
						[id, faceKey(opening.host), String(index)],
						'Opening is too close to a host edge',
						clearance
					)
				];
	});
	if (rim.some((point) => !insideOrOn(point, outline, tolerance))) {
		failures.push(
			failed('L2', [id, faceKey(opening.host)], 'Opening extends outside its host boundary')
		);
	}
	return failures;
}

function sharedMaterial(context: Measurements, opening: Opening, landed: boolean) {
	const { id, host, group } = opening;
	const connectedSpans = context.input.geometry.links.flatMap(({ id, role, ends }) =>
		role !== 'support' &&
		landed &&
		ends.some(({ module, socket }) => module === host.body && socket === host.face)
			? [id]
			: []
	);
	const declaredGuests = context.input.operations.flatMap((operation) =>
		(operation.kind === 'pierce' && operation.openings.includes(id)) ||
		(operation.kind === 'insert-intent' && operation.mode === 'pierce' && group === operation.id)
			? [operation.guest]
			: []
	);
	return new Set([host.body, ...connectedSpans, ...declaredGuests]);
}

function neighborMargins(
	context: Measurements,
	opening: Opening,
	face: Plane,
	rim: readonly Vec2[],
	landed: boolean
) {
	const exempt = sharedMaterial(context, opening, landed);
	const gapByBody = new Map<string, number>();
	for (const solid of context.solids) {
		if (exempt.has(solid.body)) continue;
		const gap = regionGap(rim, section(solid, face));
		if (gap < minimum)
			gapByBody.set(solid.body, Math.min(gap, gapByBody.get(solid.body) ?? Infinity));
	}
	return [...gapByBody].map(([body, gap]) =>
		failed('L2', [opening.id, body], 'Opening is too close to neighboring material', gap)
	);
}

export function measureOpeningMargins(context: Measurements, landedDoors: ReadonlySet<string>) {
	return context.openings.flatMap((opening) => {
		const { id, plane, hostBoundary, rimM } = opening;
		if (!plane || !hostBoundary)
			return [failed('L2', [id], 'Opening has no resolved host boundary')];
		const rim = rimM.map(plane.project);
		if (!isSimpleRing(rim) || rimM.some((point) => Math.abs(plane.depth(point)) > tolerance))
			return [failed('L2', [id], 'Opening rim is degenerate or off its host plane')];
		const landed = landedDoors.has(id);
		return [
			...edgeMargins(opening, plane, hostBoundary, landed),
			...neighborMargins(context, opening, plane, rim, landed)
		];
	});
}
