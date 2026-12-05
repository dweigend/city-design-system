import type { Vec2, Vec3 } from '$lib/core/geometry';
import { arc, Builder, look, type Look } from '../../../lab/kit';
import { PILOT_LOGIC_CONFIG } from './config';
import {
	PILOT_CAMERA,
	PILOT_LOOKS,
	boundsOf,
	box,
	carveVolume,
	emitWeldedSolid,
	insertVolume,
	solid,
	type Box3,
	type Solid
} from './kit';
import type {
	PilotArmResult,
	TaggedBody,
	TaggedConnector,
	TaggedDatum,
	TaggedOpening,
	VariantId
} from './measure';

const transferConfig = {
	storeyHeightM: 1.25,
	rimHalfM: 0.045,
	trayRimM: 0.3,
	pocketGapM: 0.2,
	studioSillRiseM: 0.75,
	studioGridColumns: 4,
	studioGridRows: 4,
	mullionM: 0.04,
	portRevealM: 0.2,
	navySlotRevealM: 0.5,
	flightWidthM: 1.1,
	runPerRise: 1.28,
	maxRiserM: 0.22,
	railHeightM: 0.95,
	railInsetDivisor: 10,
	handrailRadiusM: 0.03,
	railPostRadiusM: 0.016,
	hallWidth: 6,
	hallDepth: 5,
	eave: 7,
	ridge: 9,
	toothCount: 3,
	towerExposure: 3,
	towerLevel: 10,
	portCount: 3,
	firstPortLevel: 3,
	pavilionWidth: 5,
	pavilionDepth: 4,
	pavilionUnderside: 4,
	pavilionLevel: 7,
	pavilionGlassSill: 5,
	pavilionGlassHead: 6,
	deckWidth: 4,
	deckDepth: 4,
	coreWidth: 3,
	coreDepth: 4,
	coreLevel: 6,
	screenWidth: 4,
	screenLow: 3,
	screenHigh: 6,
	portalLevel: 10,
	portalBeamBottom: 9,
	ribCount: 6,
	garageJamb: 4
} as const;

const {
	storeyHeightM: S,
	rimHalfM,
	trayRimM,
	pocketGapM,
	studioSillRiseM,
	studioGridColumns,
	studioGridRows,
	mullionM,
	portRevealM,
	navySlotRevealM,
	flightWidthM,
	runPerRise,
	maxRiserM,
	railHeightM,
	handrailRadiusM,
	railPostRadiusM
} = transferConfig;
const { openingEdgeMarginM: studioRevealM, minReadableOffsetM, toleranceM } = PILOT_LOGIC_CONFIG;
const J = S / 2;
const groundZ = 0;
const fullStoreyM = 2 * S;
const portRadiusM = minReadableOffsetM / 2;
const doorRevealM = navySlotRevealM;
const railInsetM = studioRevealM / transferConfig.railInsetDivisor;
const railEndGapM = 2 * mullionM;
const railPostPitchM = trayRimM;
const profileSteps = studioGridColumns * studioGridRows;
const mid = (a: number, b: number) => (a + b) / 2;
const floor = (level: number) => level - rimHalfM;
const crest = (level: number) => level + rimHalfM;

const { concrete, navy, mint, mustard, charcoal, white } = PILOT_LOOKS;
const paleConcrete = look('white');
const steel = look('steel', { edge: false });
const glass = look('glass', { finish: 'glass', edge: false });
const slateBlue = look('#527A94');
const ochrePlaster = look('#B48454');
const sandPlaster = look('#CEAD8C');
const mutedCopper = look('#9C7D67', { edge: false });

type Facade = '-x' | '-y';
type FacadeOpening = TaggedOpening & { face: Facade };
type Profile = readonly Vec2[];

function facadeBox(
	face: Facade,
	plane: number,
	depth: number,
	a: number,
	b: number,
	z0: number,
	z1: number
) {
	return face === '-y'
		? box(a, b, plane, plane + depth, z0, z1)
		: box(plane, plane + depth, a, b, z0, z1);
}

function facadeProfile(
	b: Builder,
	face: Facade,
	plane: number,
	depth: number,
	profile: Profile,
	finish: Look
) {
	if (face === '-y') {
		b.extrude([...profile], [0, plane, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], depth, finish);
	} else {
		b.extrude([...profile], [plane, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0], depth, finish);
	}
}

function opening(
	id: string,
	hostId: string,
	face: Facade,
	kind: TaggedOpening['kind'],
	plane: number,
	a: number,
	b: number,
	sill: number,
	head: number,
	depth: number
): FacadeOpening {
	return {
		id,
		hostId,
		face,
		kind,
		bounds: facadeBox(face, plane, depth, a, b, sill, head),
		axisKind: face === '-y' ? 'x' : 'y',
		bayAxisCoord: mid(a, b),
		...(kind === 'door' ? { thresholdZ: sill } : {})
	};
}

function faceFrame({ face, bounds: [x0, x1, y0, y1, sill, head] }: FacadeOpening) {
	const [a, end, plane, back] = face === '-y' ? [x0, x1, y0, y1] : [y0, y1, x0, x1];
	return { a, end, plane, back, sill, head, depth: back - plane };
}

function recess(b: Builder, aperture: FacadeOpening, rows?: number) {
	const { face } = aperture;
	const { a, end, plane, back, sill, head, depth } = faceFrame(aperture);
	b.box(...facadeBox(face, back - mullionM, mullionM, a, end, sill, head), charcoal);
	if (!rows) return;
	const glazing = plane + depth / 2;
	const halfBar = mullionM / 2;
	b.box(...facadeBox(face, glazing, halfBar, a, end, sill, head), glass);
	const bar = (a: number, end: number, sill: number, head: number) =>
		b.box(...facadeBox(face, glazing - halfBar, mullionM, a, end, sill, head), white);
	for (let c = 0; c <= studioGridColumns; c++) {
		const x = a + ((end - a) * c) / studioGridColumns;
		bar(Math.max(a, x - halfBar), Math.min(end, x + halfBar), sill, head);
	}
	for (let r = 0; r <= rows; r++) {
		const z = sill + ((head - sill) * r) / rows;
		bar(a, end, Math.max(sill, z - halfBar), Math.min(head, z + halfBar));
	}
}

/** Restores the wall between a circular cut and its rectangular CSG cut. */
function roundReveal(
	points: Profile,
	edge: number,
	emit: (profile: Profile) => void,
	occupy: (u0: number, u1: number, v0: number, v1: number) => Box3
) {
	const boxes: Box3[] = [];
	const center = Math.floor(points.length / 2);
	for (const half of [points.slice(0, center + 1), points.slice(center)]) {
		const first = half[0];
		const last = half[half.length - 1];
		const profile = [...half];
		if (last[1] !== edge) profile.push([last[0], edge]);
		if (first[1] !== edge) profile.push([first[0], edge]);
		emit(profile);
	}
	for (let i = 1; i < points.length; i++) {
		const [u0, v0] = points[i - 1];
		const [u1, v1] = points[i];
		const inner = edge >= v0 && edge >= v1 ? Math.max(v0, v1) : Math.min(v0, v1);
		if (Math.abs(edge - inner) > 0) {
			boxes.push(
				occupy(Math.min(u0, u1), Math.max(u0, u1), Math.min(inner, edge), Math.max(inner, edge))
			);
		}
	}
	return boxes;
}

function towerPorthole(b: Builder, aperture: FacadeOpening) {
	const { a, end, plane, depth, sill, head } = faceFrame(aperture);
	const { face } = aperture;
	const u = mid(a, end);
	const z = mid(sill, head);
	const backing = plane + depth;
	const material = (from: number, to: number, edge: number) =>
		roundReveal(
			arc(portRadiusM, profileSteps, from, to).map(([x, y]): Vec2 => [u + x, z + y]),
			edge,
			(profile) => facadeProfile(b, face, plane, depth, profile, navy),
			(u0, u1, z0, z1) => facadeBox(face, plane, depth, u0, u1, z0, z1)
		);
	const normal: Vec3 = face === '-y' ? [0, -1, 0] : [-1, 0, 0];
	const point = (p: number): Vec3 => (face === '-y' ? [u, p, z] : [p, u, z]);
	b.disc(point(backing - mullionM / 2), normal, portRadiusM, mullionM, charcoal);
	const ring = arc(portRadiusM, 2 * profileSteps, 0, 2 * Math.PI);
	const innerScale = (portRadiusM - mullionM) / portRadiusM;
	const collar: Vec3[][] = [];
	const collarPoint = ([x, height]: Vec2, scale: number, p: number): Vec3 =>
		face === '-y' ? [u + x * scale, p, z + height * scale] : [p, u + x * scale, z + height * scale];
	for (let i = 1; i < ring.length; i++) {
		const a = ring[i - 1];
		const c = ring[i];
		const front = plane - mullionM;
		const af = collarPoint(a, 1, front);
		const cf = collarPoint(c, 1, front);
		const ai = collarPoint(a, innerScale, front);
		const ci = collarPoint(c, innerScale, front);
		collar.push(
			[af, cf, ci, ai],
			[collarPoint(a, 1, plane), collarPoint(c, 1, plane), cf, af],
			[collarPoint(c, innerScale, plane), collarPoint(a, innerScale, plane), ai, ci]
		);
	}
	plates(b, face === '-y' ? collar : collar.map((quad) => quad.reverse()), steel);
	return [...material(0, Math.PI, head), ...material(Math.PI, 2 * Math.PI, sill)];
}

function towerDoor(b: Builder, aperture: FacadeOpening) {
	const { face } = aperture;
	const { a, end, plane, depth, back, sill, head } = faceFrame(aperture);
	const axis = mid(a, end);
	const spring = head - J;
	const crown: Vec2[] = arc(J, profileSteps, 0, Math.PI).map(([u, v]) => [axis + u, spring + v]);
	facadeProfile(b, face, back - mullionM, mullionM, [[a, sill], [end, sill], ...crown], charcoal);
	return roundReveal(
		crown,
		head,
		(profile) => facadeProfile(b, face, plane, depth, profile, navy),
		(u0, u1, z0, z1) => facadeBox(face, plane, depth, u0, u1, z0, z1)
	);
}

function tray(bounds: Box3, level: number): Box3 {
	const [x0, x1, y0, y1] = bounds;
	return box(
		x0 + trayRimM,
		x1 - trayRimM,
		y0 + trayRimM,
		y1 - trayRimM,
		floor(level),
		crest(level)
	);
}

function plates(b: Builder, profiles: readonly (readonly Vec3[])[], finish: Look) {
	const indices: number[] = [];
	const positions: number[] = [];
	let base = 0;
	for (const points of profiles) {
		for (let i = 1; i < points.length - 1; i++) indices.push(base, base + i, base + i + 1);
		positions.push(...points.flat());
		base += points.length;
	}
	b.add({ kind: 'mesh', positions, indices }, finish);
}

function plate(b: Builder, points: readonly Vec3[], finish: Look) {
	plates(b, [points], finish);
}

function roofLiner(b: Builder, [x0, x1, y0, y1, z]: Box3, pocket?: Box3) {
	const surface = box(x0, x1, y0, y1, z, z + mullionM / profileSteps);
	for (const [a, c, d, e, , top] of carveVolume(
		solid('liner', charcoal, surface),
		...(pocket ? [pocket] : [])
	).boxes) {
		plate(
			b,
			[
				[a, d, top],
				[c, d, top],
				[c, e, top],
				[a, e, top]
			],
			charcoal
		);
	}
}

function body(
	part: Solid,
	role: TaggedBody['role'],
	bounds: Box3,
	support?: Pick<TaggedBody, 'parentId' | 'relation' | 'cantilever'>
): TaggedBody {
	return { id: part.id, role, bounds, boxes: part.boxes, ...support };
}

/** Inscribed contact pieces for a non-orthogonal prism. The visible mesh uses its full profile. */
function rampPieces(
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	bottom: number,
	heightAt: (x: number) => number
) {
	return Array.from({ length: profileSteps }, (_, i) => {
		const a = x0 + ((x1 - x0) * i) / profileSteps;
		const b = x0 + ((x1 - x0) * (i + 1)) / profileSteps;
		return box(a, b, y0, y1, bottom, Math.min(heightAt(a), heightAt(b)));
	}).filter((part) => part[5] > bottom);
}

function levelRail(b: Builder, start: Vec3, end: Vec3) {
	const span = Math.hypot(end[0] - start[0], end[1] - start[1]);
	for (let d = railPostPitchM; d <= span - toleranceM; d += railPostPitchM) {
		const x = start[0] + ((end[0] - start[0]) * d) / span;
		const y = start[1] + ((end[1] - start[1]) * d) / span;
		b.rod([x, y, start[2] - railHeightM], [x, y, start[2]], railPostRadiusM, steel);
	}
}

function stair(b: Builder, towerWest: number, door: FacadeOpening): TaggedConnector {
	const { a: doorY0, end: doorY1, sill: threshold } = faceFrame(door);
	const landY0 = doorY0 - J;
	const landY1 = doorY1 + J;
	const inner = towerWest - minReadableOffsetM;
	const outer = inner - flightWidthM;
	const rise = threshold - groundZ;
	const run = rise * runPerRise;
	const footY = landY0 - run;
	const count = Math.ceil(rise / maxRiserM);
	const tread = run / count;
	const riser = rise / count;
	const railX = outer + railInsetM;
	const railZ = threshold + railHeightM;
	const slopeZ = (y: number) =>
		groundZ + riser + railHeightM + ((y - footY) * (rise - riser)) / run;
	const steps = Array.from({ length: count }, (_, i) => {
		const y = footY + (i + 0.5) * tread;
		const z = groundZ + (i + 1) * riser;
		b.rod([railX, y, z], [railX, y, slopeZ(y)], railPostRadiusM, steel);
		return box(outer, inner, footY + i * tread, footY + (i + 1) * tread, groundZ, z);
	});
	const landing = box(outer, towerWest, landY0, landY1, groundZ, threshold);
	emitWeldedSolid(b, solid('tower-stair', mustard, ...steps, landing));
	const firstY = footY + tread / 2;
	const turn: Vec3 = [railX, landY1 - railInsetM, railZ];
	const flightTop: Vec3 = [railX, landY0, railZ];
	const end: Vec3 = [towerWest - railEndGapM, turn[1], railZ];
	b.tube([[railX, firstY, slopeZ(firstY)], flightTop, turn, end], handrailRadiusM, steel);
	levelRail(b, flightTop, turn);
	levelRail(b, turn, end);
	// The grounded steps and landing form the exterior connector, with the landing at the door sill.
	return {
		id: 'tower-stair',
		kind: 'stair',
		start: [mid(outer, inner), footY, groundZ],
		end: [towerWest, mid(doorY0, doorY1), threshold],
		startTarget: { kind: 'ground', z: groundZ, xyBounds: [outer, inner, footY, footY] },
		endTarget: {
			kind: 'door',
			id: door.hostId,
			z: threshold,
			xyBounds: [towerWest, towerWest, doorY0, doorY1]
		}
	};
}

function terrace(b: Builder, bounds: Box3) {
	const [x0, x1, y0, y1, , z] = bounds;
	const stripeTop = z - mullionM;
	const stripeBottom = z - J;
	b.box(x0, x1, y0, y1, stripeTop, z, concrete);
	const darkFaces: Vec3[][] = [
		[
			[x0, y1, groundZ],
			[x1, y1, groundZ],
			[x1, y0, groundZ],
			[x0, y0, groundZ]
		]
	];
	const stripeFaces: Vec3[][] = [];
	const side = (a: number, end: number, point: (u: number, z: number) => Vec3) => {
		for (let i = 0; i < profileSteps; i++) {
			const left = a + ((end - a) * i) / profileSteps;
			const right = a + ((end - a) * (i + 1)) / profileSteps;
			const center = mid(left, right);
			const peak = stripeBottom + portRadiusM / 2;
			darkFaces.push([
				point(left, groundZ),
				point(right, groundZ),
				point(right, stripeBottom),
				point(center, peak),
				point(left, stripeBottom)
			]);
			for (const [u, v, lowU, lowV] of [
				[left, center, stripeBottom, peak],
				[center, right, peak, stripeBottom]
			]) {
				stripeFaces.push([
					point(u, lowU),
					point(v, lowV),
					point(v, stripeTop),
					point(u, stripeTop)
				]);
			}
		}
	};
	side(x0, x1, (x, height) => [x, y0, height]);
	side(x1, x0, (x, height) => [x, y1, height]);
	side(y1, y0, (y, height) => [x0, y, height]);
	side(y0, y1, (y, height) => [x1, y, height]);
	plates(b, darkFaces, charcoal);
	plates(b, stripeFaces, sandPlaster);
	const rail: [Vec3, Vec3] = [
		[x0 + railInsetM, y0 + railInsetM, z + railHeightM],
		[x1 - railInsetM, y0 + railInsetM, z + railHeightM]
	];
	b.tube(rail, handrailRadiusM, steel);
	levelRail(b, ...rail);
}

function brace(b: Builder, foot: Vec3, head: Vec3) {
	const [x0, y, z0] = foot;
	const [x1, , z1] = head;
	const slope = (x1 - x0) / (z1 - z0);
	const section = portRadiusM / 2;
	const halfX = section * Math.hypot(1, slope);
	const y0 = y - section;
	const y1 = y + section;
	facadeProfile(
		b,
		'-y',
		y0,
		y1 - y0,
		[
			[x0 - halfX, z0],
			[x0 + halfX, z0],
			[x1 + halfX, z1],
			[x1 - halfX, z1]
		],
		charcoal
	);
	const boxes = Array.from({ length: profileSteps }, (_, i) => {
		const a = i / profileSteps;
		const c = (i + 1) / profileSteps;
		return box(
			x0 + (x1 - x0) * c - halfX,
			x0 + (x1 - x0) * a + halfX,
			y0,
			y1,
			z0 + (z1 - z0) * a,
			z0 + (z1 - z0) * c
		);
	});
	return body(
		solid('pavilion-brace', charcoal, ...boxes),
		'other',
		box(x0 - halfX, x1 + halfX, y0, y1, z0, z1),
		{ parentId: 'terrace', relation: 'rests-on' }
	);
}

export function buildTransferTh18(_variant: VariantId = 'base'): PilotArmResult {
	const b = new Builder();
	const bodies: TaggedBody[] = [];
	const openings: TaggedOpening[] = [];
	const datums: TaggedDatum[] = [];
	const datum = (bodyId: string, label: string, kind: TaggedDatum['kind'], z: number) =>
		datums.push({ bodyId, id: label, kind, z });
	const trayDatums = (id: string, level: number) => {
		datum(id, `${id}-tray`, 'roof', floor(level));
		datum(id, `${id}-crest`, 'parapet', crest(level));
	};

	const F = -2 * S;
	const hallEast = transferConfig.hallWidth * S;
	const R = F + transferConfig.hallDepth * S;
	const eave = transferConfig.eave * S;
	const ridge = transferConfig.ridge * S;
	const hallWalls = box(0, hallEast, F, R, groundZ, eave);
	const towerWest = -transferConfig.towerExposure * S;
	const towerEast = S;
	const towerFront = R - S;
	const towerRear = R + transferConfig.towerExposure * S;
	const towerLevel = transferConfig.towerLevel * S;
	const towerBase = S;
	const tower = box(towerWest, towerEast, towerFront, towerRear, towerBase, crest(towerLevel));
	const plinth = box(towerWest, towerEast, towerFront, towerRear, groundZ, towerBase);
	const towerMass = solid('tower', navy, tower);
	const towerPlinth = solid('tower-plinth', concrete, plinth);
	emitWeldedSolid(b, towerPlinth);
	bodies.push(body(towerPlinth, 'plinth', plinth));
	datum(towerPlinth.id, 'tower-plinth-top', 'roof', towerBase);

	const garageLeft = S;
	const sharedJamb = transferConfig.garageJamb * S;
	const garageHead = 2 * S;
	const serviceRight = hallEast - J;
	const serviceLeft = serviceRight - S;
	const facadeHead = eave - J;
	const hallGrids = [
		opening(
			'hall-west-grid',
			'hall',
			'-x',
			'window',
			0,
			F + J,
			towerFront - J,
			S + studioSillRiseM,
			facadeHead,
			studioRevealM
		),
		opening(
			'hall-front-grid',
			'hall',
			'-y',
			'window',
			F,
			garageLeft - minReadableOffsetM,
			sharedJamb,
			garageHead + J,
			facadeHead,
			studioRevealM
		)
	];
	const hallDoors = [
		opening(
			'hall-garage',
			'hall',
			'-y',
			'door',
			F,
			garageLeft,
			sharedJamb,
			groundZ,
			garageHead,
			doorRevealM
		),
		opening(
			'hall-service',
			'hall',
			'-y',
			'door',
			F,
			serviceLeft,
			serviceRight,
			groundZ,
			garageHead,
			doorRevealM
		)
	];
	const hallApertures = [...hallGrids, ...hallDoors];
	const hall = carveVolume(
		insertVolume(solid('hall', concrete, hallWalls), towerMass, {
			face: '+y',
			depthM: S,
			planeM: R
		}).host,
		plinth,
		...hallApertures.map(({ bounds }) => bounds)
	);
	const band = box(0, hallEast, F, R, groundZ, S);
	const hallUpper = carveVolume(hall, band);
	const hallLower = carveVolume({ ...hall, look: paleConcrete }, box(0, hallEast, F, R, S, eave));
	emitWeldedSolid(b, hallUpper);
	emitWeldedSolid(b, hallLower);
	const pitch = hallEast / transferConfig.toothCount;
	const teeth: Box3[] = [];
	for (let i = 0; i < transferConfig.toothCount; i++) {
		const left = i * pitch;
		const right = left + pitch;
		const highAt = (x: number) => ridge - ((ridge - eave) * (x - left)) / pitch;
		const segments =
			left < towerEast
				? [
						[left, F, towerFront],
						[towerEast, towerFront, R]
					]
				: [[left, F, R]];
		for (const [x, front, rear] of segments) {
			facadeProfile(
				b,
				'-y',
				front,
				rear - front,
				[
					[x, eave],
					[x, highAt(x)],
					[right, eave]
				],
				slateBlue
			);
			teeth.push(...rampPieces(x, right, front, rear, eave, highAt));
		}
	}
	bodies.push(
		body(
			{ ...hall, boxes: [...hall.boxes, ...teeth] },
			'main',
			box(0, hallEast, F, R, groundZ, ridge)
		)
	);
	datum(hall.id, 'hall-eaves', 'roof', eave);
	datum(hall.id, 'hall-ridges', 'roof', ridge);
	openings.push(...hallApertures);
	for (const grid of hallGrids) recess(b, grid, studioGridRows);
	for (const door of hallDoors) {
		recess(b, door);
		const { a, end } = faceFrame(door);
		plate(
			b,
			[
				[a, F - S, groundZ],
				[end, F - S, groundZ],
				[end, F, groundZ],
				[a, F, groundZ]
			],
			concrete
		);
		datum(hall.id, `${door.id}-approach`, 'landing', groundZ);
		datum(hall.id, `${door.id}-threshold`, 'threshold', groundZ);
	}
	const westPipeY = towerFront - railInsetM;
	const frontPipeX = serviceLeft - railInsetM;
	const frontPipeY = F - railInsetM;
	b.tube(
		[
			[-railInsetM, westPipeY, S],
			[-railInsetM, westPipeY, facadeHead],
			[0, westPipeY, facadeHead]
		],
		handrailRadiusM,
		mutedCopper
	);
	b.tube(
		[
			[frontPipeX + railEndGapM, frontPipeY, garageHead + J],
			[frontPipeX, frontPipeY, garageHead + J],
			[frontPipeX, frontPipeY, facadeHead],
			[frontPipeX, F, facadeHead]
		],
		handrailRadiusM,
		mutedCopper
	);

	const portFrontX = -2 * S;
	const portWestY = towerFront + S;
	const firstPortZ = transferConfig.firstPortLevel * S;
	const ports = Array.from({ length: transferConfig.portCount }, (_, i) => {
		const z = firstPortZ + i * fullStoreyM;
		return (
			[
				['-y', towerFront, portFrontX, 'tower-front-ports'],
				['-x', towerWest, portWestY, 'tower-west-ports']
			] as const
		).map(([face, plane, axis, repetitionGroup]) => ({
			...opening(
				`${repetitionGroup}-${i + 1}`,
				'tower',
				face,
				'porthole',
				plane,
				axis - portRadiusM,
				axis + portRadiusM,
				z - portRadiusM,
				z + portRadiusM,
				portRevealM
			),
			repetitionGroup
		}));
	}).flat();
	const portTop = firstPortZ + (transferConfig.portCount - 1) * fullStoreyM + portRadiusM;
	const slot = opening(
		'tower-upper-slot',
		'tower',
		'-y',
		'window',
		towerFront,
		-S - studioSillRiseM / 2,
		-S + studioSillRiseM / 2,
		portTop,
		towerLevel - J,
		navySlotRevealM
	);
	const threshold = 2 * S;
	const doorY1 = towerRear - J;
	const stairDoor = opening(
		'tower-stair-door',
		'tower',
		'-x',
		'door',
		towerWest,
		doorY1 - S,
		doorY1,
		threshold,
		threshold + fullStoreyM,
		doorRevealM
	);
	openings.push(...ports, slot, stairDoor);

	const ventX = mid(towerWest, towerEast);
	const ventY = mid(towerFront, towerRear);
	const ventFloor = floor(towerLevel);
	const ventBase = ventFloor - J;
	const ventTop = towerLevel + 2 * S;
	const ventPocketBottom = ventBase - pocketGapM - rimHalfM;
	const pocketRadius = J + pocketGapM;
	const ventPocket = box(
		ventX - pocketRadius,
		ventX + pocketRadius,
		ventY - pocketRadius,
		ventY + pocketRadius,
		ventPocketBottom,
		ventFloor
	);
	const towerTray = tray(tower, towerLevel);
	const cutTower = carveVolume(
		towerMass,
		towerTray,
		ventPocket,
		...ports.map(({ bounds }) => bounds),
		slot.bounds,
		stairDoor.bounds
	);
	emitWeldedSolid(b, cutTower);
	roofLiner(
		b,
		towerTray,
		box(ventPocket[0], ventPocket[1], ventPocket[2], ventPocket[3], ventPocketBottom, towerLevel)
	);
	const pocketSurround = ([0, Math.PI] as const).flatMap((start) =>
		roundReveal(
			arc(pocketRadius, profileSteps, start, start + Math.PI).map(([x, y]): Vec2 => [
				ventX + x,
				ventY + y
			]),
			ventY + (start === 0 ? pocketRadius : -pocketRadius),
			(profile) =>
				b.extrude(
					[...profile],
					[0, 0, ventPocketBottom],
					[1, 0, 0],
					[0, 1, 0],
					[0, 0, 1],
					ventFloor - ventPocketBottom,
					navy
				),
			(x0, x1, y0, y1) => box(x0, x1, y0, y1, ventPocketBottom, ventFloor)
		)
	);
	const cylinder = (radius: number, z0: number, z1: number, finish: Look) =>
		b.extrude(
			arc(radius, 2 * profileSteps, 0, 2 * Math.PI).slice(0, -1),
			[ventX, ventY, z0],
			[1, 0, 0],
			[0, 1, 0],
			[0, 0, 1],
			z1 - z0,
			finish
		);
	cylinder(pocketRadius, ventPocketBottom, ventPocketBottom + mullionM, charcoal);
	cylinder(J / 2, ventPocketBottom, ventBase, navy);
	cylinder(J, ventBase, ventTop, mint);
	const diskBearing = (radius: number, z0: number, z1: number) => {
		const half = radius / Math.SQRT2;
		return box(ventX - half, ventX + half, ventY - half, ventY + half, z0, z1);
	};
	bodies.push(
		body(
			{
				...cutTower,
				boxes: [
					...cutTower.boxes,
					...pocketSurround,
					diskBearing(J / 2, ventPocketBottom, ventBase),
					...ports.flatMap((port) => towerPorthole(b, port)),
					...towerDoor(b, stairDoor)
				]
			},
			'tower',
			tower,
			{ parentId: towerPlinth.id, relation: 'rests-on' }
		)
	);
	bodies.push(
		body(
			solid('tower-vent', mint, diskBearing(J, ventBase, ventTop)),
			'roof-box',
			box(ventX - J, ventX + J, ventY - J, ventY + J, ventBase, ventTop),
			{ parentId: towerMass.id, relation: 'inserted-in' }
		)
	);
	recess(b, slot);
	trayDatums(towerMass.id, towerLevel);
	datum('tower-vent', 'vent-cap', 'roof', ventTop);
	datum(towerMass.id, 'tower-door-threshold', 'threshold', threshold);
	datum(towerMass.id, 'tower-stair-landing', 'landing', threshold);
	const connector = stair(b, towerWest, stairDoor);

	const pavWest = hallEast + S;
	const pavEast = pavWest + transferConfig.pavilionWidth * S;
	const pavFront = F + 2 * S;
	const pavBack = pavFront + transferConfig.pavilionDepth * S;
	const pavBase = transferConfig.pavilionUnderside * S;
	const pavLevel = transferConfig.pavilionLevel * S;
	const pavilion = box(pavWest, pavEast, pavFront, pavBack, pavBase, crest(pavLevel));
	const bearing = box(pavWest, pavEast, pavBack - S, pavBack, groundZ, pavBase);
	const deckFront = F - S;
	const deckRear = deckFront + transferConfig.deckDepth * S;
	const deckEast = pavWest + transferConfig.deckWidth * S;
	const deckLevel = 2 * S;
	const deck = box(pavWest, deckEast, deckFront, deckRear, groundZ, deckLevel);
	terrace(b, deck);
	bodies.push(body(solid('terrace', charcoal, deck), 'plinth', deck));
	datum('terrace', 'terrace-deck', 'roof', deckLevel);
	bodies.push(
		brace(b, [pavWest + J, pavFront + J, deckLevel], [pavWest + 2 * S, pavFront + J, pavBase])
	);
	b.box(pavWest, pavEast, pavBack - S, pavBack, groundZ, S, paleConcrete);
	b.box(pavWest, pavEast, pavBack - S, pavBack, S, pavBase, mint);
	bodies.push(body(solid('pavilion-bearing', mint, bearing), 'other', bearing));
	const glazingSill = transferConfig.pavilionGlassSill * S;
	const glazingHead = transferConfig.pavilionGlassHead * S;
	const pavilionGlazing = [
		opening(
			'pavilion-front-band',
			'pavilion',
			'-y',
			'window',
			pavFront,
			pavWest + J,
			pavEast - J,
			glazingSill,
			glazingHead,
			trayRimM
		),
		opening(
			'pavilion-west-band',
			'pavilion',
			'-x',
			'window',
			pavWest,
			pavFront + J,
			pavBack - J,
			glazingSill,
			glazingHead,
			trayRimM
		)
	];
	const pavTray = tray(pavilion, pavLevel);
	const pav = carveVolume(
		solid('pavilion', ochrePlaster, pavilion),
		pavTray,
		...pavilionGlazing.map(({ bounds }) => bounds)
	);
	emitWeldedSolid(b, pav);
	roofLiner(b, pavTray);
	bodies.push(
		body(pav, 'wing', pavilion, {
			parentId: 'pavilion-bearing',
			cantilever: true,
			relation: 'cantilever'
		})
	);
	openings.push(...pavilionGlazing);
	for (const aperture of pavilionGlazing) recess(b, aperture, 1);
	trayDatums(pav.id, pavLevel);

	const coreRear = pavBack + transferConfig.coreDepth * S;
	const coreLevel = transferConfig.coreLevel * S;
	const coreWidth = transferConfig.coreWidth * S;
	const core = box(pavWest, pavWest + coreWidth, pavBack, coreRear, groundZ, crest(coreLevel));
	const insertLevel = coreLevel + 2 * S;
	const insertX = pavWest + coreWidth / 2;
	const insertFront = pavBack + S;
	const insertBase = floor(coreLevel) - J;
	const insert = box(
		insertX - S,
		insertX + S,
		insertFront,
		insertFront + 2 * S,
		insertBase,
		crest(insertLevel)
	);
	const insertPocket = box(
		insert[0] - pocketGapM,
		insert[1] + pocketGapM,
		insert[2] - pocketGapM,
		insert[3] + pocketGapM,
		insertBase - pocketGapM - rimHalfM,
		floor(coreLevel)
	);
	const coreTray = tray(core, coreLevel);
	const seat = box(
		insertX - J,
		insertX + J,
		insertFront + J,
		insertFront + S + J,
		insertPocket[4],
		insertBase
	);
	const coreCut = carveVolume(solid('rear-core', concrete, core), coreTray, insertPocket);
	const coreMass = { ...coreCut, boxes: [...coreCut.boxes, seat] };
	emitWeldedSolid(b, coreMass);
	roofLiner(
		b,
		coreTray,
		box(
			insertPocket[0],
			insertPocket[1],
			insertPocket[2],
			insertPocket[3],
			insertPocket[4],
			coreLevel
		)
	);
	roofLiner(b, insertPocket, seat);
	bodies.push(body(coreMass, 'other', core));
	const insertTray = tray(insert, insertLevel);
	const insertMass = carveVolume(solid('rear-insert', mustard, insert), insertTray);
	emitWeldedSolid(b, insertMass);
	roofLiner(b, insertTray);
	bodies.push(
		body(insertMass, 'roof-box', insert, { parentId: coreMass.id, relation: 'inserted-in' })
	);
	trayDatums(coreMass.id, coreLevel);
	trayDatums(insertMass.id, insertLevel);

	const screenLeft = pavEast;
	const screenRight = screenLeft + transferConfig.screenWidth * S;
	const screenFront = pavFront + S;
	const screenBack = pavBack + S;
	const screenLow = transferConfig.screenLow * S;
	const screenHigh = transferConfig.screenHigh * S;
	const rakeEnd = screenRight - J;
	const rakeHeight = (x: number) =>
		screenLow + (screenHigh - screenLow) * Math.min(1, (x - screenLeft) / (rakeEnd - screenLeft));
	const screenProfile: Vec2[] = [
		[screenLeft, groundZ],
		[screenRight, groundZ],
		[screenRight, screenHigh],
		[rakeEnd, screenHigh],
		[screenLeft, screenLow]
	];
	facadeProfile(b, '-y', screenFront, J, screenProfile, concrete);
	const screenReturn = box(rakeEnd, screenRight, screenFront + J, screenBack, groundZ, screenHigh);
	b.box(...screenReturn, concrete);
	const liningInset = mullionM / profileSteps;
	const innerY = screenFront + J + liningInset;
	const innerX = rakeEnd - liningInset;
	plate(
		b,
		[
			[screenLeft, innerY, groundZ],
			[screenLeft, innerY, screenLow],
			[rakeEnd, innerY, screenHigh],
			[rakeEnd, innerY, groundZ]
		],
		charcoal
	);
	plate(
		b,
		[
			[innerX, screenFront + J, groundZ],
			[innerX, screenFront + J, screenHigh],
			[innerX, screenBack, screenHigh],
			[innerX, screenBack, groundZ]
		],
		charcoal
	);
	const screenJoin = box(rakeEnd, screenRight, screenFront, screenFront + J, groundZ, screenHigh);
	bodies.push(
		body(
			solid(
				'court-screen',
				concrete,
				...rampPieces(screenLeft, rakeEnd, screenFront, screenFront + J, groundZ, rakeHeight),
				screenJoin,
				screenReturn
			),
			'other',
			box(screenLeft, screenRight, screenFront, screenBack, groundZ, screenHigh)
		)
	);
	datum('court-screen', 'screen-rake-low', 'parapet', screenLow);
	datum('court-screen', 'screen-rake-high', 'parapet', screenHigh);
	datum('court-screen', 'screen-return-crest', 'parapet', screenHigh);

	const portalWest = hallEast;
	const portalEast = screenRight + S;
	const portalFront = screenBack;
	const portalLevel = transferConfig.portalLevel * S;
	const beamBottom = transferConfig.portalBeamBottom * S;
	const ribDepth = minReadableOffsetM;
	const ribPitch = 2 * ribDepth;
	const portalRear = portalFront + (transferConfig.ribCount - 1) * ribPitch + ribDepth;
	const spineX = mid(portalWest, portalEast);
	const ribs = Array.from({ length: transferConfig.ribCount }, (_, i) => {
		const y = portalFront + i * ribPitch;
		const back = y + ribDepth;
		return [
			box(portalWest, portalWest + S, y, back, groundZ, beamBottom),
			box(portalEast - S, portalEast, y, back, groundZ, beamBottom),
			box(portalWest, portalEast, y, back, beamBottom, portalLevel)
		];
	}).flat();
	const spine = box(
		spineX - J / 2,
		spineX + J / 2,
		portalFront,
		portalRear,
		beamBottom,
		portalLevel
	);
	const portal = solid('rear-portal', white, ...ribs, spine);
	emitWeldedSolid(b, portal);
	for (let i = 0; i < transferConfig.ribCount; i++) {
		const y = portalFront + i * ribPitch;
		const back = y + ribDepth;
		const west = portalWest + S + liningInset;
		const east = portalEast - S - liningInset;
		const underside = beamBottom - liningInset;
		plate(
			b,
			[
				[west, y, groundZ],
				[west, back, groundZ],
				[west, back, beamBottom],
				[west, y, beamBottom]
			],
			charcoal
		);
		plate(
			b,
			[
				[east, back, groundZ],
				[east, y, groundZ],
				[east, y, beamBottom],
				[east, back, beamBottom]
			],
			charcoal
		);
		plate(
			b,
			[
				[west, back, underside],
				[east, back, underside],
				[east, y, underside],
				[west, y, underside]
			],
			charcoal
		);
	}
	bodies.push(body(portal, 'other', boundsOf(portal.boxes)));
	datum(portal.id, 'portal-crown', 'roof', portalLevel);

	return {
		scene: {
			id: 'pilot-th18',
			title: 'House B · Hybrid transfer',
			camera: PILOT_CAMERA,
			focus: b.bounds(1.5),
			drawables: b.parts
		},
		geometry: {
			arm: 'H-transfer',
			house: 'house-b',
			variant: 'base',
			storeyHeightM: S,
			sourceFile: 'src/routes/architecture/modules/specimens/lab/PILOT/transfer-th18.ts',
			bodies,
			openings,
			connectors: [connector],
			datums
		}
	};
}
