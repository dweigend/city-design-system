import { bounds, distance, type Vec3 } from '../../core/geometry';
import { defaults } from '../../../config/variant-acceptance';
import { faceKey, failed, near, type Measurements } from './context';
import { ringGap } from './measurement-geometry';

import { readPortKey } from '../../domain/module-body';
import { measureCirculation } from './circulation';
import type { HorizontalAxis, PilotRelations } from './types';

type Opening = Measurements['openings'][number];

type ReadOpening = (id: string) => Opening | undefined;

function sideMargins(opening: Opening | undefined, axis: HorizontalAxis) {
	const outer = bounds(opening?.hostBoundary ?? []);
	const rim = bounds(opening?.rimM ?? []);
	return outer && rim ? [rim.min[axis] - outer.min[axis], outer.max[axis] - rim.max[axis]] : [];
}

function glazing(relations: PilotRelations['glazing'], opening: ReadOpening) {
	return (relations ?? []).flatMap(({ id, axis, centerM, jambM }) => {
		const pane = opening(id);
		const [, right] = sideMargins(pane, axis);
		return pane && near(pane.center[axis], centerM) && right >= jambM - defaults.geometryToleranceM
			? []
			: [failed('H8', [id], 'Glazing misses its bay axis or leaves too little solid jamb')];
	});
}

function ranks(relations: PilotRelations['ranks'], opening: ReadOpening) {
	return (relations ?? []).flatMap(({ a, b, pitchM }) => {
		const left = a.map((id) => opening(id)?.center[2] ?? NaN);
		const right = b.map((id) => opening(id)?.center[2] ?? NaN);
		const paired = left.length >= 2 && left.length === right.length;
		const aligned = left.every((z, i) => near(z, right[i]));
		const repeated = left.slice(1).every((z, i) => near(z - left[i], pitchM));
		return paired && aligned && repeated
			? []
			: [failed('H9', [...a, ...b], 'Porthole ranks miss their shared pitch and corner alignment')];
	});
}

function openingEdge(opening: Opening | undefined, side: 'min' | 'max') {
	return bounds(opening?.rimM ?? [])?.[side][2];
}

function slots(relations: PilotRelations['slots'], opening: ReadOpening) {
	return (relations ?? []).flatMap(({ sill, crown, slit, axis, jambM }) => {
		const low = openingEdge(opening(sill), 'min');
		const high = openingEdge(opening(crown), 'max');
		const [left, right] = sideMargins(opening(slit), axis);
		return low !== undefined &&
			high !== undefined &&
			near(low, high) &&
			near(left, jambM) &&
			near(right, jambM)
			? []
			: [failed('H10', [sill, crown, slit], 'Aligned slot or equal slit jambs miss their datum')];
	});
}

function jambs(relations: PilotRelations['jambs'], opening: ReadOpening) {
	return (relations ?? []).flatMap(({ door, loggia, axis, offsetM }) => {
		const a = bounds(opening(door)?.rimM ?? []);
		const b = bounds(opening(loggia)?.rimM ?? []);
		return a &&
			b &&
			near(a.max[axis], b.max[axis]) &&
			a.min[axis] - b.min[axis] >= offsetM - defaults.geometryToleranceM
			? []
			: [failed('H11', [door, loggia], 'Door and loggia miss the shared jamb or clear offset')];
	});
}

function doorThreshold(opening: Opening | undefined, point: Vec3) {
	const rim = bounds(opening?.rimM ?? []);
	return (
		rim &&
		near(point[2], rim.min[2]) &&
		point.every((value, axis) => value >= rim.min[axis] && value <= rim.max[axis])
	);
}

function stairs(relations: PilotRelations['stairs'], context: Measurements, opening: ReadOpening) {
	if (!relations?.length) return [];
	const missed = new Set(measureCirculation(context).failures.map(({ subjects }) => subjects[0]));
	return relations.flatMap((rule) => {
		const { link, ground, landing } = rule;
		const flight = context.input.geometry.links.find(
			({ id, role }) => id === link && role === 'stair'
		);
		const same = (a: Vec3, b: Vec3) =>
			near(distance(a, b), /* Exact arithmetic: coincident points have zero distance. */ 0);
		const ends = flight?.contactsM;
		const endpoints = ends?.some((a) => same(a, ground)) && ends.some((a) => same(a, landing));
		const subject = 'door' in rule ? rule.door : readPortKey(rule.port);
		const threshold =
			'door' in rule
				? doorThreshold(opening(rule.door), landing)
				: flight?.ends.some(
						(port, i) => readPortKey(port) === subject && same(flight.contactsM[i], landing)
					) && !missed.has(link);
		return endpoints && threshold
			? []
			: [failed('H12', [link, subject], 'Stair misses grade or the declared threshold')];
	});
}

function readCrest(
	context: Measurements,
	crest: NonNullable<PilotRelations['trays']>[number]['crest']
) {
	const key = faceKey(crest);
	return (
		context.faces.get(key) ??
		context.input.geometry.faces.find(
			({ role, source }) => role === 'exterior' && faceKey(source) === key
		)
	);
}

function trayMargin(cut: Opening | undefined) {
	if (!cut?.hostBoundary || !cut.plane) return 0;
	const { project } = cut.plane;
	return ringGap(cut.rimM.map(project), cut.hostBoundary.map(project));
}

function trays(relations: PilotRelations['trays'], context: Measurements, opening: ReadOpening) {
	return (relations ?? []).flatMap(
		({ opening: id, floor, crest, datumM, floorM = datumM, rimM }) => {
			const cut = opening(id);
			const base = context.faces.get(faceKey(floor));
			const edge = readCrest(context, crest);
			return base?.outerM.every((point) => near(point[2], floorM)) &&
				edge?.outerM.every((point) => near(point[2], datumM)) &&
				cut?.rimM.every((point) => near(point[2], datumM)) &&
				trayMargin(cut) >= rimM - defaults.geometryToleranceM
				? []
				: [failed('H14', [id], 'Roof tray rim or assembly datum is out of tolerance')];
		}
	);
}

export function readPilotRelations(context: Measurements) {
	const rules = context.input.pilotRelations;
	if (!rules) return [];
	const byId = new Map(context.openings.map((opening) => [opening.id, opening]));
	const opening = (id: string) => byId.get(id);
	return [
		...glazing(rules.glazing, opening),
		...ranks(rules.ranks, opening),
		...slots(rules.slots, opening),
		...jambs(rules.jambs, opening),
		...stairs(rules.stairs, context, opening),
		...trays(rules.trays, context, opening)
	];
}
