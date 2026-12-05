import type { Vec2, Vec3 } from '$lib/core/geometry';
import { arc, Builder } from '../../../lab/kit';
import { PILOT_LOGIC_CONFIG } from './config';
import {
	archedDoor,
	boundsOf,
	box,
	carveVolume,
	emitWeldedSolid,
	hullGlass,
	insertVolume,
	PILOT_CAMERA,
	PILOT_LOOKS as looks,
	shadowLiner,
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

const houseConfig = {
	mainStoreys: 3,
	mainWidthInModules: 6,
	mainDepthM: 7.25,
	towerWidthInModules: 2,
	wingWidthM: 4.25,
	westExposureM: 1.75
} as const;

const { openingEdgeMarginM, minReadableOffsetM, toleranceM } = PILOT_LOGIC_CONFIG;
const styleConfig = {
	groundZ: 0,
	storeyHeightM: 1.25,
	rimHalfM: 0.045,
	trayRimM: 0.3,
	pocketGapM: 0.2,
	studioGlazingShare: 0.7,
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
	handrailRadiusM: 0.03,
	railPostRadiusM: 0.016,
	entranceLiftM: 1.2,
	narrowScale: 0.8,
	wideScale: 1.4
} as const;
const { groundZ, storeyHeightM, rimHalfM, trayRimM, pocketGapM, mullionM } = styleConfig;
const fullStoreyM = 2 * storeyHeightM;
const jambM = storeyHeightM / 2;
const portRadiusM = minReadableOffsetM / 2;
const studioRevealM = openingEdgeMarginM;
const cameraPaddingM = 1.5;
const detailConfig = { portSegmentsPerQuarter: 8, postSegments: 6 } as const;

const roof = (level: number) => level - rimHalfM;
const crest = (level: number) => level + rimHalfM;
const tray = ([x0, x1, y0, y1]: Box3, level: number) =>
	box(x0 + trayRimM, x1 - trayRimM, y0 + trayRimM, y1 - trayRimM, roof(level), crest(level));

const footprintAt = ([x0, x1, y0, y1]: Box3, z0: number, z1: number) => box(x0, x1, y0, y1, z0, z1);

const onFront = (x0: number, x1: number, y: number, depth: number, z0: number, z1: number) =>
	box(x0, x1, y, y + depth, z0, z1);

const onWest = (x: number, depth: number, y0: number, y1: number, z0: number, z1: number) =>
	box(x, x + depth, y0, y1, z0, z1);

function deriveLevels(variant: VariantId) {
	const storeyChange = variant === 'storeys-minus1' ? -1 : variant === 'storeys-plus1' ? 1 : 0;
	const lift = variant === 'tall-entrance' ? styleConfig.entranceLiftM : 0;
	const storeys = houseConfig.mainStoreys + storeyChange;
	const plinthZ = storeyHeightM + lift;
	const thresholdZ = fullStoreyM + lift;
	const roseLevel = storeys * fullStoreyM + lift;
	const navyLevel = roseLevel + 3 * storeyHeightM;
	const mintLevel =
		houseConfig.mainStoreys * fullStoreyM + (1 + storeyChange) * storeyHeightM + lift;
	const boxLevel = roseLevel + fullStoreyM;
	const levelElevationsM = [
		...new Set([groundZ, plinthZ, thresholdZ, roseLevel, navyLevel, mintLevel, boxLevel])
	].sort((a, b) => a - b);
	return {
		storeys,
		plinthZ,
		thresholdZ,
		roseLevel,
		navyLevel,
		mintLevel,
		boxLevel,
		levelElevationsM
	};
}

type Levels = ReturnType<typeof deriveLevels>;

function derivePlan(variant: VariantId, levels: Levels) {
	const { narrowScale, wideScale } = styleConfig;
	const { mainWidthInModules, mainDepthM, towerWidthInModules, wingWidthM, westExposureM } =
		houseConfig;
	const widthScale =
		variant === 'width-0.8' ? narrowScale : variant === 'width-1.4' ? wideScale : 1;
	const bayCount = variant === 'extra-bay' ? 2 : 1;
	const navyWestX = 0;
	const towerWidthM = towerWidthInModules * storeyHeightM;
	const insertionM = towerWidthM / 2;
	const seamX = navyWestX + insertionM;
	const navyEastX = navyWestX + towerWidthM;
	const mintEastX = seamX + wingWidthM;
	const mainFrontY = -fullStoreyM;
	const navyFrontY = mainFrontY - westExposureM;
	const rearY = fullStoreyM - minReadableOffsetM;
	const mainRearY = mainFrontY + mainDepthM;
	const bayWidthM = mainWidthInModules * storeyHeightM * widthScale - insertionM;
	const mainWestX = navyWestX - bayCount * bayWidthM;
	const boxAxisX = navyWestX - bayWidthM / 2 - storeyHeightM / 4;
	const boxSideM = fullStoreyM;
	const boxFrontY = jambM;
	const boxBackY = boxFrontY + boxSideM;
	const boxWestX = boxAxisX - boxSideM / 2;
	const boxEastX = boxAxisX + boxSideM / 2;
	const boxBaseZ = roof(levels.roseLevel) - jambM;
	const seatInsetM = boxSideM / 4;

	const rose = box(
		mainWestX,
		seamX,
		mainFrontY,
		mainRearY,
		levels.plinthZ,
		crest(levels.roseLevel)
	);
	const navy = box(
		navyWestX,
		navyEastX,
		navyFrontY,
		rearY,
		levels.plinthZ,
		crest(levels.navyLevel)
	);
	const mint = box(seamX, mintEastX, mainFrontY, rearY, groundZ, crest(levels.mintLevel));
	const roofBox = box(boxWestX, boxEastX, boxFrontY, boxBackY, boxBaseZ, crest(levels.boxLevel));
	const plinthPieces = [rose, navy].map((body) => footprintAt(body, groundZ, levels.plinthZ));
	const seat = box(
		boxWestX + seatInsetM,
		boxEastX - seatInsetM,
		boxFrontY + seatInsetM,
		boxBackY - seatInsetM,
		boxBaseZ - pocketGapM - rimHalfM,
		boxBaseZ
	);

	return {
		rose,
		navy,
		mint,
		roofBox,
		plinthPieces,
		seat,
		insertionM,
		seamX,
		bayCount,
		bayWidthM,
		boxAxisX,
		towerWidthM
	};
}

type Plan = ReturnType<typeof derivePlan>;

const ids = {
	plinth: 'plinth',
	rose: 'rose-studio',
	navy: 'navy-slab',
	mint: 'mint-wing',
	roofBox: 'mustard-roof-box'
} as const;

function assembleMasses(plan: Plan, levels: Levels) {
	const { rose, navy, mint, roofBox, plinthPieces, seat, insertionM, seamX } = plan;
	const slab = solid(ids.navy, looks.navy, navy);
	const boxGuest = solid(ids.roofBox, looks.mustard, roofBox);
	const plinth = solid(ids.plinth, looks.concrete, ...plinthPieces);
	const studioHost = insertVolume(solid(ids.rose, looks.rose, rose), slab, {
		face: '+x',
		depthM: insertionM,
		planeM: seamX
	}).host;
	const wingHost = insertVolume(
		carveVolume(solid(ids.mint, looks.mint, mint), ...plinthPieces),
		slab,
		{
			face: '-x',
			depthM: insertionM,
			planeM: seamX
		}
	).host;
	const boxInsert = insertVolume(carveVolume(studioHost, tray(rose, levels.roseLevel)), boxGuest, {
		face: '+z',
		planeM: roof(levels.roseLevel),
		depthM: jambM,
		clearanceM: pocketGapM
	});
	return {
		plinth,
		rose: { ...boxInsert.host, boxes: [...boxInsert.host.boxes, seat] },
		navy: carveVolume(slab, tray(navy, levels.navyLevel)),
		mint: carveVolume(wingHost, tray(mint, levels.mintLevel)),
		roofBox: carveVolume(boxInsert.guest, tray(roofBox, levels.boxLevel))
	};
}

type FaceOpening = TaggedOpening & {
	face: '-x' | '-y';
	bayAxisCoord: number;
	bayWidthM: number;
};

function opening(
	id: string,
	hostId: string,
	kind: TaggedOpening['kind'],
	face: FaceOpening['face'],
	bounds: Box3,
	bayAxisCoord: number,
	bayWidthM: number
): FaceOpening {
	return {
		id,
		hostId,
		kind,
		face,
		bounds,
		bayAxisCoord,
		bayWidthM,
		axisKind: face === '-x' ? 'y' : 'x'
	};
}

function layOutOpenings(plan: Plan, levels: Levels) {
	const { bayCount, bayWidthM, boxAxisX, seamX, towerWidthM } = plan;
	const [mainWestX, , mainFrontY] = plan.rose;
	const [navyWestX, , navyFrontY, rearY] = plan.navy;
	const [, mintEastX] = plan.mint;
	const [boxWestX, boxEastX, boxFrontY] = plan.roofBox;
	const { storeys, plinthZ, roseLevel, navyLevel, mintLevel, boxLevel, thresholdZ } = levels;
	const { studioGlazingShare, studioSillRiseM, portRevealM, navySlotRevealM } = styleConfig;

	const studioWidthM = (bayWidthM - 2 * jambM) * studioGlazingShare;
	const studios = Array.from({ length: bayCount }, (_, index) => {
		const bayRightX = mainWestX + (index + 1) * bayWidthM;
		const axis = bayRightX - jambM - studioWidthM / 2;
		const bounds = onFront(
			axis - studioWidthM / 2,
			axis + studioWidthM / 2,
			mainFrontY,
			studioRevealM,
			plinthZ + studioSillRiseM,
			roseLevel - jambM
		);
		return {
			...opening(`studio-window-${index + 1}`, ids.rose, 'window', '-y', bounds, axis, bayWidthM),
			...(bayCount > 1 ? { repetitionGroup: 'studio-windows' } : {})
		};
	});

	const westAxisY = (navyFrontY + mainFrontY) / 2;
	const frontAxisX = seamX;
	const portholeZ = Array.from(
		{ length: storeys },
		(_, index) => plinthZ + storeyHeightM + jambM + index * fullStoreyM
	);
	const ports = portholeZ.flatMap((z, index) => [
		{
			...opening(
				`west-porthole-${index + 1}`,
				ids.navy,
				'porthole',
				'-x',
				onWest(
					navyWestX,
					portRevealM,
					westAxisY - portRadiusM,
					westAxisY + portRadiusM,
					z - portRadiusM,
					z + portRadiusM
				),
				westAxisY,
				houseConfig.westExposureM
			),
			repetitionGroup: 'west-portholes'
		},
		{
			...opening(
				`front-porthole-${index + 1}`,
				ids.navy,
				'porthole',
				'-y',
				onFront(
					frontAxisX - portRadiusM,
					frontAxisX + portRadiusM,
					navyFrontY,
					portRevealM,
					z - portRadiusM,
					z + portRadiusM
				),
				frontAxisX,
				towerWidthM
			),
			repetitionGroup: 'front-portholes'
		}
	]);

	const lastPortHighZ = portholeZ[storeys - 1] + portRadiusM;
	const navySlotAxisY = rearY - storeyHeightM - jambM;
	const navySlotHalfWidthM = studioSillRiseM / 2;
	const navySlot = opening(
		'navy-slot',
		ids.navy,
		'window',
		'-x',
		onWest(
			navyWestX,
			navySlotRevealM,
			navySlotAxisY - navySlotHalfWidthM,
			navySlotAxisY + navySlotHalfWidthM,
			lastPortHighZ,
			navyLevel - jambM
		),
		navySlotAxisY,
		rearY - mainFrontY
	);
	const boxSlotSillZ = boxLevel - storeyHeightM;
	const boxSlot = opening(
		'roof-box-slit',
		ids.roofBox,
		'window',
		'-y',
		onFront(
			boxWestX + jambM,
			boxEastX - jambM,
			boxFrontY,
			trayRimM,
			boxSlotSillZ,
			boxSlotSillZ + minReadableOffsetM
		),
		boxAxisX,
		boxEastX - boxWestX
	);

	const entryRightX = mintEastX - jambM;
	const doorWidthM = storeyHeightM;
	const archRadiusM = doorWidthM / 2;
	const doorAxisX = entryRightX - archRadiusM;
	const doorHeadZ = thresholdZ + fullStoreyM;
	const archSpringZ = doorHeadZ - archRadiusM;
	const door = {
		...opening(
			'arched-door',
			ids.mint,
			'door',
			'-y',
			onFront(
				entryRightX - doorWidthM,
				entryRightX,
				mainFrontY,
				navySlotRevealM,
				thresholdZ,
				doorHeadZ
			),
			doorAxisX,
			houseConfig.wingWidthM
		),
		thresholdZ
	};
	const loggiaLeftX = entryRightX - doorWidthM - minReadableOffsetM;
	const loggiaAxisX = (loggiaLeftX + entryRightX) / 2;
	const loggiaHeadZ = mintLevel - jambM;
	const loggia = opening(
		'upper-loggia',
		ids.mint,
		'loggia',
		'-y',
		onFront(
			loggiaLeftX,
			entryRightX,
			mainFrontY,
			storeyHeightM,
			Math.max(doorHeadZ + jambM, loggiaHeadZ - storeyHeightM - jambM),
			loggiaHeadZ
		),
		loggiaAxisX,
		houseConfig.wingWidthM
	);

	return { studios, ports, navySlot, boxSlot, door, loggia, archRadiusM, archSpringZ };
}

const reflectBox = ([x0, x1, y0, y1, z0, z1]: Box3): Box3 => [-x1, -x0, y0, y1, z0, z1];
const reflectPoint = ([x, y, z]: Vec3): Vec3 => [-x, y, z];
const reflectXY = ([x0, x1, y0, y1]: readonly [number, number, number, number]) =>
	[-x1, -x0, y0, y1] as const;

type Placement = {
	bounds: (bounds: Box3) => Box3;
	point: (point: Vec3) => Vec3;
};

/** Reflected inputs let the primitives regenerate their outward winding. */
function makePlacement(mirrored: boolean): Placement {
	return {
		bounds: mirrored ? reflectBox : (bounds) => bounds,
		point: mirrored ? reflectPoint : (point) => point
	};
}

function recessBack(b: Builder, bounds: Box3, face: TaggedOpening['face']) {
	const [x0, x1, y0, y1, z0, z1] = bounds;
	const thickness = mullionM / 2;
	if (face === '-y') b.box(x0, x1, y1 - thickness, y1, z0, z1, looks.dark);
	else if (face === '-x') b.box(x1 - thickness, x1, y0, y1, z0, z1, looks.dark);
	else b.box(x0, x0 + thickness, y0, y1, z0, z1, looks.dark);
}

function drawStudioGrid(b: Builder, bounds: Box3) {
	const [x0, x1, y0, y1, z0, z1] = bounds;
	const glassY = (y0 + y1) / 2;
	const halfBar = mullionM / 2;
	const { studioGridColumns, studioGridRows } = styleConfig;
	const barCenter = (min: number, max: number, divisions: number, index: number) =>
		Math.min(max - halfBar, Math.max(min + halfBar, min + ((max - min) * index) / divisions));
	b.box(x0, x1, glassY, glassY + halfBar, z0, z1, hullGlass);
	const bars: Box3[] = [];
	for (let i = 0; i <= studioGridColumns; i++) {
		const x = barCenter(x0, x1, studioGridColumns, i);
		bars.push(box(x - halfBar, x + halfBar, glassY - mullionM, glassY, z0, z1));
	}
	for (let i = 0; i <= studioGridRows; i++) {
		const z = barCenter(z0, z1, studioGridRows, i);
		bars.push(box(x0, x1, glassY - mullionM, glassY, z - halfBar, z + halfBar));
	}
	emitWeldedSolid(b, solid('studio-grid', looks.white, ...bars));
}

/** Fit round reveals into the rectangular construction cuts. */
function drawPorthole(b: Builder, port: FaceOpening, place: Placement) {
	const [x0, x1, y0, y1, z0, z1] = port.bounds;
	const west = port.face === '-x';
	const z = (z0 + z1) / 2;
	const origin = place.point(west ? [x0, port.bayAxisCoord, z] : [port.bayAxisCoord, y0, z]);
	const along = place.point(west ? [0, 1, 0] : [1, 0, 0]);
	const inward = place.point(west ? [1, 0, 0] : [0, 1, 0]);
	const vertical: Vec3 = [0, 0, 1];
	const collarRadiusM = portRadiusM - mullionM;
	const quarters = [
		[1, 1],
		[-1, 1],
		[-1, -1],
		[1, -1]
	] as const;
	for (const [index, [signA, signZ]] of quarters.entries()) {
		const start = (index * Math.PI) / 2;
		const end = start + Math.PI / 2;
		const outer = arc(portRadiusM, detailConfig.portSegmentsPerQuarter, start, end);
		const inner = arc(collarRadiusM, detailConfig.portSegmentsPerQuarter, start, end);
		const corner: Vec2 = [signA * portRadiusM, signZ * portRadiusM];
		b.extrude(
			[corner, ...outer],
			origin,
			along,
			vertical,
			inward,
			west ? x1 - x0 : y1 - y0,
			looks.navy
		);
		for (let i = 1; i < outer.length; i++) {
			b.extrude(
				[outer[i - 1], outer[i], inner[i], inner[i - 1]],
				origin,
				along,
				vertical,
				inward,
				mullionM,
				looks.steel
			);
		}
	}
	const backOffsetM = styleConfig.portRevealM - mullionM / 2;
	const backCenter: Vec3 = [
		origin[0] + inward[0] * backOffsetM,
		origin[1] + inward[1] * backOffsetM,
		z
	];
	b.disc(
		backCenter,
		place.point(west ? [-1, 0, 0] : [0, -1, 0]),
		portRadiusM,
		mullionM / 2,
		looks.dark
	);
}

function drawPocketWalls(b: Builder, [x0, x1, y0, y1, z0]: Box3, deckZ: number) {
	const depth = mullionM / 2;
	b.box(
		x0 - pocketGapM,
		x0 - pocketGapM + depth,
		y0 - pocketGapM,
		y1 + pocketGapM,
		z0 - pocketGapM,
		deckZ,
		shadowLiner
	);
	b.box(
		x1 + pocketGapM - depth,
		x1 + pocketGapM,
		y0 - pocketGapM,
		y1 + pocketGapM,
		z0 - pocketGapM,
		deckZ,
		shadowLiner
	);
	b.box(
		x0 - pocketGapM + depth,
		x1 + pocketGapM - depth,
		y0 - pocketGapM,
		y0 - pocketGapM + depth,
		z0 - pocketGapM,
		deckZ,
		shadowLiner
	);
	b.box(
		x0 - pocketGapM + depth,
		x1 + pocketGapM - depth,
		y1 + pocketGapM - depth,
		y1 + pocketGapM,
		z0 - pocketGapM,
		deckZ,
		shadowLiner
	);
}

type Openings = ReturnType<typeof layOutOpenings>;

function drawEntranceStair(
	b: Builder,
	navy: Box3,
	door: Openings['door'],
	place: Placement,
	mirrored: boolean
): TaggedConnector {
	const [doorLeftX, doorRightX, yFace] = door.bounds;
	const [, , yFlight] = navy;
	const { thresholdZ, bayAxisCoord: doorAxisX } = door;
	const { flightWidthM, runPerRise, maxRiserM, railHeightM, handrailRadiusM, railPostRadiusM } =
		styleConfig;
	const railInsetM = studioRevealM / 10;
	const railEndGapM = mullionM * 2;
	const railPostPitchM = trayRimM;
	const xLanding = doorLeftX - portRadiusM;
	const xEnd = doorRightX + portRadiusM;
	const yOuter = yFlight - flightWidthM;
	const rise = thresholdZ - groundZ;
	const flightRunM = rise * runPerRise;
	const x0 = xLanding - flightRunM;
	const count = Math.ceil(rise / maxRiserM);
	const treadM = flightRunM / count;
	const riserM = rise / count;
	const railY = yOuter + railInsetM;
	const railEndX = xEnd - railInsetM;
	const railEndY = yFace - railEndGapM;
	const railTopZ = thresholdZ + railHeightM;
	const railSlopeZ = (x: number) =>
		groundZ + riserM + railHeightM + ((x - x0) * (rise - riserM)) / flightRunM;

	const treads = Array.from({ length: count }, (_, index) =>
		box(
			x0 + index * treadM,
			index + 1 === count ? xLanding : x0 + (index + 1) * treadM,
			yOuter,
			yFlight,
			groundZ,
			groundZ + (index + 1) * riserM
		)
	);
	const landing = box(xLanding, xEnd, yOuter, yFace, groundZ, thresholdZ);
	emitWeldedSolid(
		b,
		solid('entrance-stair', looks.mustard, ...[...treads, landing].map(place.bounds))
	);

	const firstCenterX = x0 + treadM / 2;
	const railPath: Vec3[] = [
		[firstCenterX, railY, railSlopeZ(firstCenterX)],
		[xLanding, railY, railTopZ],
		[railEndX, railY, railTopZ],
		[railEndX, railEndY, railTopZ]
	];
	b.tube(railPath.map(place.point), handrailRadiusM, looks.steel);
	const post = (x: number, y: number, footZ: number, headZ: number) =>
		b.rod(
			place.point([x, y, footZ]),
			place.point([x, y, headZ]),
			railPostRadiusM,
			looks.steel,
			detailConfig.postSegments
		);
	for (const [left, right, , , , treadZ] of treads) {
		const x = (left + right) / 2;
		post(x, railY, treadZ, railSlopeZ(x));
	}
	for (let x = xLanding + railPostPitchM; x <= railEndX - toleranceM; x += railPostPitchM)
		post(x, railY, thresholdZ, railTopZ);
	for (let y = railY + railPostPitchM; y <= railEndY - toleranceM; y += railPostPitchM)
		post(railEndX, y, thresholdZ, railTopZ);

	const groundXY = [x0, x0, yOuter, yFlight] as const;
	const doorXY = [doorLeftX, doorRightX, yFace, yFace] as const;
	return {
		id: 'entrance-stair',
		kind: 'stair',
		start: place.point([x0, (yOuter + yFlight) / 2, groundZ]),
		end: place.point([doorAxisX, yFace, thresholdZ]),
		startTarget: {
			kind: 'ground',
			z: groundZ,
			xyBounds: mirrored ? reflectXY(groundXY) : groundXY
		},
		endTarget: {
			kind: 'door',
			id: ids.mint,
			z: thresholdZ,
			xyBounds: mirrored ? reflectXY(doorXY) : doorXY
		}
	};
}

function roofDatums(levels: Levels): TaggedDatum[] {
	const { plinthZ, roseLevel, navyLevel, mintLevel, boxLevel, thresholdZ } = levels;
	const assemblies = [
		[ids.rose, roseLevel],
		[ids.navy, navyLevel],
		[ids.mint, mintLevel],
		[ids.roofBox, boxLevel]
	] as const;
	return [
		{ id: 'plinth-deck', kind: 'roof', bodyId: ids.plinth, z: plinthZ },
		...assemblies.flatMap(([bodyId, level]): TaggedDatum[] => [
			{ id: `${bodyId}-roof`, kind: 'roof', bodyId, z: roof(level) },
			{ id: `${bodyId}-parapet`, kind: 'parapet', bodyId, z: crest(level) }
		]),
		{ id: 'entrance-landing', kind: 'landing', z: thresholdZ },
		{ id: 'door-threshold', kind: 'threshold', bodyId: ids.mint, z: thresholdZ }
	];
}

export function buildArmH(variant: VariantId = 'base'): PilotArmResult {
	const levels = deriveLevels(variant);
	const plan = derivePlan(variant, levels);
	const masses = assembleMasses(plan, levels);
	const { studios, ports, navySlot, boxSlot, door, loggia, archRadiusM, archSpringZ } =
		layOutOpenings(plan, levels);
	const mirrored = variant === 'mirrored';
	const place = makePlacement(mirrored);
	const b = new Builder();
	const bodies: TaggedBody[] = [];

	function emitBody(
		mass: Solid,
		envelope: Box3,
		role: TaggedBody['role'],
		support?: Pick<TaggedBody, 'parentId' | 'relation'>
	) {
		const boxes = mass.boxes.map(place.bounds);
		emitWeldedSolid(b, { ...mass, boxes });
		bodies.push({ id: mass.id, role, bounds: place.bounds(envelope), boxes, ...support });
	}

	emitBody(masses.plinth, boundsOf(plan.plinthPieces), 'plinth');
	emitBody(carveVolume(masses.rose, ...studios.map(({ bounds }) => bounds)), plan.rose, 'main', {
		parentId: ids.plinth,
		relation: 'rests-on'
	});
	emitBody(
		carveVolume(masses.navy, ...ports.map(({ bounds }) => bounds), navySlot.bounds),
		plan.navy,
		'tower',
		{ parentId: ids.plinth, relation: 'rests-on' }
	);
	emitBody(carveVolume(masses.mint, door.bounds, loggia.bounds), plan.mint, 'wing');
	emitBody(carveVolume(masses.roofBox, boxSlot.bounds), plan.roofBox, 'roof-box', {
		parentId: ids.rose,
		relation: 'inserted-in'
	});

	for (const studio of studios) {
		const bounds = place.bounds(studio.bounds);
		recessBack(b, bounds, studio.face);
		drawStudioGrid(b, bounds);
	}
	for (const port of ports) drawPorthole(b, port, place);
	for (const recess of [navySlot, boxSlot, door, loggia]) {
		const face = mirrored && recess.face === '-x' ? '+x' : recess.face;
		recessBack(b, place.bounds(recess.bounds), face);
	}
	const [, , doorFrontY, doorBackY] = door.bounds;
	archedDoor(
		b,
		place.point([door.bayAxisCoord, doorBackY, archSpringZ]),
		archRadiusM,
		doorBackY - doorFrontY,
		looks.mint
	);
	drawPocketWalls(b, place.bounds(plan.roofBox), roof(levels.roseLevel));
	const connector = drawEntranceStair(b, plan.navy, door, place, mirrored);

	const openings = [...studios, ...ports, navySlot, boxSlot, door, loggia];
	const tags: TaggedOpening[] = mirrored
		? openings.map((tag) => ({
				...tag,
				face: tag.face === '-x' ? '+x' : tag.face,
				bayAxisCoord: tag.axisKind === 'x' ? -tag.bayAxisCoord : tag.bayAxisCoord,
				bounds: place.bounds(tag.bounds)
			}))
		: openings;

	const scene = {
		id: `pilot-arm-h-${variant}`,
		title: 'House A · Arm H',
		drawables: b.parts,
		camera: PILOT_CAMERA,
		focus: b.bounds(cameraPaddingM),
		seed: variant === 'seed-2' ? 2 : 1
	} satisfies PilotArmResult['scene'] & { seed: number };
	return {
		scene,
		geometry: {
			arm: 'H',
			house: 'house-a',
			variant,
			storeyHeightM,
			levelElevationsM: levels.levelElevationsM,
			bodies,
			openings: tags,
			connectors: [connector],
			datums: roofDatums(levels),
			sourceFile: 'src/routes/architecture/modules/specimens/lab/PILOT/arm-h.ts'
		}
	};
}
