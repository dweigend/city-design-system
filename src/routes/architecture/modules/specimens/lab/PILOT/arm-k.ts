import type { Vec3 } from '$lib/core/geometry';
import { Builder, look, type LabScene } from '../../../lab/kit';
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
	pocketLiner,
	porthole,
	shadowLiner,
	solid,
	studioGrid,
	wedgeStair,
	type Box3,
	type Solid,
	type WedgeStair
} from './kit';
import type {
	PilotArmBuilder,
	TaggedBuilding,
	TaggedConnector,
	TaggedOpening,
	VariantId
} from './measure';

const stair: WedgeStair = {
	x0: 1.7,
	xLanding: 4.9,
	xEnd: 6.7,
	yOuter: -4.6,
	yFlight: -3.5,
	yFace: -2.2,
	rise: 2.8,
	count: 12
};

const storeyHeightM = 2.5;
const studio = { x0: -2.8, x1: 0.6, z0: 2.0, z1: 6.7, yFace: -2.5, depth: 0.6 };
const mintDoor = box(5.0, 6.2, -2.2, -1.7, 2.8, 5.5);
const mintLoggia = box(4.3, 6.1, -2.2, -0.9, 6.1, 8.1);
const yellowSlot = box(-3.35, -1.35, 0.6, 0.9, 9.05, 9.45);
const navySlot = box(1.0, 1.5, -0.3, 0.8, 8.05, 10.3);

const portholeRadius = 0.28;
const portholeRows = [3.1, 5.6, 8.1];
const portholeGroups = [
	{ id: 'navy-west', face: '-x', normal: [-1, 0, 0], xy: [1.0, -3.0] },
	{ id: 'navy-front', face: '-y', normal: [0, -1, 0], xy: [2.1, -3.5] }
] as const;

function drawDetails(
	b: Builder,
	pocket: Box3,
	yellowTray: number,
	navyTray: number
): TaggedOpening[] {
	studioGrid(b, studio, {
		frame: looks.white,
		glass: hullGlass,
		back: looks.dark,
		stair: look('steel', { edge: false }),
		rail: looks.white
	});
	pocketLiner(b, pocket, shadowLiner);
	const openings: TaggedOpening[] = [
		{
			id: 'studio-window',
			hostId: 'pink-cube',
			face: '-y',
			kind: 'window',
			bounds: box(
				studio.x0,
				studio.x1,
				studio.yFace,
				studio.yFace + studio.depth,
				studio.z0,
				studio.z1
			)
		}
	];
	for (const [index, z] of portholeRows.entries()) {
		for (const {
			id,
			face,
			normal,
			xy: [x, y]
		} of portholeGroups) {
			porthole(b, [x, y, z], normal, portholeRadius, 0.2);
			const dx = face === '-y' ? portholeRadius : 0;
			const dy = face === '-x' ? portholeRadius : 0;
			openings.push({
				id: `${id}-${index + 1}`,
				hostId: 'navy-slab',
				face,
				kind: 'porthole',
				bounds: box(x - dx, x + dx, y - dy, y + dy, z - portholeRadius, z + portholeRadius),
				repetitionGroup: id
			});
		}
	}
	b.box(1.47, 1.5, -0.3, 0.8, 8.05, 10.3, looks.dark);
	b.box(-3.35, -1.35, 0.87, 0.9, 9.05, 9.45, looks.dark);
	b.box(-3.36, -1.34, 0.84, 2.76, yellowTray, yellowTray + 0.02, looks.dark);
	b.box(1.3, 2.9, -3.2, 1.7, navyTray, navyTray + 0.02, looks.dark);
	b.box(5.0, 6.2, -1.72, -1.7, 2.8, 5.5, looks.dark);
	b.box(4.3, 6.1, -0.92, -0.9, 6.1, 8.1, looks.dark);
	b.box(4.3, 6.1, -2.2, -0.9, 8.08, 8.1, shadowLiner);
	b.box(4.3, 4.32, -2.2, -0.9, 6.1, 8.1, shadowLiner);
	archedDoor(b, [5.6, -1.7, 4.9], 0.6, 0.5, looks.mint);
	return [
		...openings,
		{ id: 'navy-upper-slot', hostId: 'navy-slab', face: '-x', kind: 'window', bounds: navySlot },
		{
			id: 'yellow-roof-box-slot',
			hostId: 'yellow-box',
			face: '-y',
			kind: 'window',
			bounds: yellowSlot
		},
		{
			id: 'arched-door',
			hostId: 'mint-body',
			face: '-y',
			kind: 'door',
			bounds: mintDoor,
			thresholdZ: mintDoor[4]
		},
		{ id: 'mint-upper-loggia', hostId: 'mint-body', face: '-y', kind: 'loggia', bounds: mintLoggia }
	];
}

function mirrorBox<T extends Box3 | NonNullable<TaggedConnector['startTarget']['xyBounds']>>(
	bounds: T
): T {
	return [-bounds[1], -bounds[0], ...bounds.slice(2)] as unknown as T;
}

function mirrorPoint([x, y, z]: Vec3): Vec3 {
	return [-x, y, z];
}

function mirrorScene(scene: LabScene): LabScene {
	const drawables = scene.drawables.map(({ shape, ...drawable }) => {
		switch (shape.kind) {
			case 'box':
				return {
					...drawable,
					shape: { ...shape, center: mirrorPoint(shape.center), rotation: -shape.rotation }
				};
			case 'mesh': {
				const positions = Array.from(shape.positions, (value, index) =>
					index % 3 === 0 ? -value : value
				);
				const indices = Array.from(
					shape.indices,
					(_, index) =>
						shape.indices[index % 3 === 0 ? index : index % 3 === 1 ? index + 1 : index - 1]
				);
				return { ...drawable, shape: { ...shape, positions, indices } };
			}
			default:
				throw new Error(`Unexpected Arm K shape: ${shape.kind}`);
		}
	});
	const focus = scene.focus && {
		min: [-scene.focus.max[0], scene.focus.min[1], scene.focus.min[2]] as Vec3,
		max: [-scene.focus.min[0], scene.focus.max[1], scene.focus.max[2]] as Vec3
	};
	return { ...scene, drawables, focus };
}

function mirrorGeometry(geometry: TaggedBuilding): TaggedBuilding {
	const mirrorTarget = (target: TaggedConnector['startTarget']) =>
		target.xyBounds ? { ...target, xyBounds: mirrorBox(target.xyBounds) } : target;
	return {
		...geometry,
		bodies: geometry.bodies.map((body) => ({
			...body,
			bounds: mirrorBox(body.bounds),
			boxes: body.boxes?.map(mirrorBox)
		})),
		openings: geometry.openings.map((opening) => ({
			...opening,
			face: opening.face === '-x' ? '+x' : opening.face === '+x' ? '-x' : opening.face,
			bounds: mirrorBox(opening.bounds),
			bayAxisCoord:
				opening.axisKind === 'x' && opening.bayAxisCoord !== undefined
					? -opening.bayAxisCoord
					: opening.bayAxisCoord
		})),
		connectors: geometry.connectors.map((connector) => ({
			...connector,
			start: mirrorPoint(connector.start),
			end: mirrorPoint(connector.end),
			startTarget: mirrorTarget(connector.startTarget),
			endTarget: mirrorTarget(connector.endTarget)
		}))
	};
}

/** Direct port of PEN M3 v4. The seed has no effect on the fixed geometry. */
function buildCopy(variant: VariantId, _seed: number) {
	const b = new Builder();
	const topDelta =
		variant === 'storeys-minus1' ? -storeyHeightM : variant === 'storeys-plus1' ? storeyHeightM : 0;
	const baseLift = variant === 'tall-entrance' ? 1.2 : 0;
	const width = variant === 'width-0.8' ? 0.8 : variant === 'width-1.4' ? 1.4 : 1;
	const pinkCenter = (-5.0 + 2.2) / 2;
	const halfWidth = ((2.2 - -5.0) / 2) * width;
	const deck = 8.05 + topDelta;
	const pinkBounds = box(
		pinkCenter - halfWidth,
		pinkCenter + halfWidth,
		-2.5,
		4.7,
		1.3 + baseLift,
		8.5 + topDelta
	);
	const mintBounds = box(2.4, 6.6, -2.2, 1.8, baseLift, 9.0 + topDelta);
	const plinth = solid(
		'plinth',
		looks.concrete,
		box(-5.0, 2.2, -2.5, 4.7, 0, 1.3 + baseLift),
		box(1.0, 3.2, -3.5, 2.0, 0, 1.3 + baseLift)
	);
	let pink = carveVolume(
		solid('pink-cube', looks.rose, pinkBounds),
		box(-4.65, 1.85, -2.15, 4.35, deck, 9.0 + topDelta)
	);
	let mint = carveVolume(solid('mint-body', looks.mint, mintBounds), ...plinth.boxes);

	const navyRaw = solid(
		'navy-slab',
		looks.navy,
		box(0, 2.2, -3.5, 2.0, 1.3 + baseLift, 11.4 + topDelta)
	);
	const intoPink = insertVolume(pink, navyRaw, { face: '+x', depthM: 1.2, planeM: 2.2 });
	const intoMint = insertVolume(mint, intoPink.guest, { face: '-x', depthM: 0.8 });
	pink = intoPink.host;
	mint = intoMint.host;
	let navy = intoMint.guest;
	const navyBounds = boundsOf(navy.boxes);

	const gap = 0.22;
	const yellowRaw = solid('yellow-box', looks.mustard, box(-3.6, -1.1, 0.6, 3.0, 0, 2.6));
	const sunk = insertVolume(pink, yellowRaw, {
		face: '+z',
		depthM: 0.6,
		planeM: deck,
		clearanceM: gap
	});
	pink = sunk.host;
	let yellow = sunk.guest;
	const yb = boundsOf(yellow.boxes);
	const pocket = box(yb[0] - gap, yb[1] + gap, yb[2] - gap, yb[3] + gap, yb[4] - gap, deck);

	const navyTray = 11.0 + topDelta;
	const mintTray = 8.65 + topDelta;
	const yellowTray = yb[5] - 0.3;
	pink = carveVolume(pink, box(-2.8, 0.6, -2.6, -1.9, 2.0, 6.7));
	navy = carveVolume(
		navy,
		box(1.3, 2.9, -3.2, 1.7, navyTray, 12 + topDelta),
		box(0.9, 1.5, -0.3, 0.8, 8.05, 10.3)
	);
	mint = carveVolume(
		mint,
		box(3.5, 6.3, -1.9, 1.5, mintTray, 10 + topDelta),
		box(5.0, 6.2, -2.3, -1.7, 2.8, 5.5),
		box(4.3, 6.1, -2.3, -0.9, 6.1, 8.1)
	);
	yellow = carveVolume(
		yellow,
		box(-3.36, -1.34, 0.84, 2.76, yellowTray, yb[5] + 1),
		box(-3.35, -1.35, 0.5, 0.9, 9.05, 9.45)
	);

	for (const body of [plinth, pink, navy, mint, yellow]) emitWeldedSolid(b, body);
	const openings = drawDetails(b, pocket, yellowTray, navyTray);
	wedgeStair(b, stair, looks.mustard, looks.steel);

	const tag = (body: Solid, bounds: Box3) => ({ id: body.id, bounds, boxes: body.boxes });
	const scene: LabScene = {
		id: variant === 'base' ? 'pilot-k' : `pilot-k-${variant}`,
		title: variant === 'base' ? 'PILOT K · th-26 · PEN M3 v4' : `PILOT K · th-26 · ${variant}`,
		drawables: b.parts,
		camera: PILOT_CAMERA,
		focus: b.bounds(1.5)
	};
	const geometry: TaggedBuilding = {
		arm: 'K',
		house: 'th-26',
		variant,
		storeyHeightM,
		sourceFile: 'src/routes/architecture/modules/specimens/lab/PILOT/arm-k.ts',
		...(variant === 'extra-bay' && { unsupportedReason: 'copy has no bay abstraction' }),
		bodies: [
			{ ...tag(plinth, boundsOf(plinth.boxes)), role: 'plinth' },
			{ ...tag(pink, pinkBounds), role: 'main', parentId: plinth.id, relation: 'rests-on' },
			{ ...tag(navy, navyBounds), role: 'tower', parentId: plinth.id, relation: 'rests-on' },
			{ ...tag(mint, mintBounds), role: 'wing' },
			{ ...tag(yellow, yb), role: 'roof-box', parentId: pink.id, relation: 'inserted-in' }
		],
		openings,
		connectors: [
			{
				id: 'wedge-stair',
				kind: 'stair',
				start: [stair.x0, (stair.yOuter + stair.yFlight) / 2, 0],
				end: [(stair.xLanding + stair.xEnd) / 2, stair.yFace, stair.rise],
				startTarget: { kind: 'ground', z: 0 },
				endTarget: {
					kind: 'door',
					id: mint.id,
					z: mintDoor[4],
					xyBounds: [mintDoor[0], mintDoor[1], stair.yFace, stair.yFace]
				}
			}
		],
		datums: [
			{ id: 'plinth-deck', kind: 'roof', bodyId: plinth.id, z: boundsOf(plinth.boxes)[5] },
			{ id: 'pink-roof', kind: 'roof', bodyId: pink.id, z: deck },
			{ id: 'pink-parapet', kind: 'parapet', bodyId: pink.id, z: pinkBounds[5] },
			{ id: 'navy-roof', kind: 'roof', bodyId: navy.id, z: navyTray },
			{ id: 'navy-parapet', kind: 'parapet', bodyId: navy.id, z: navyBounds[5] },
			{ id: 'mint-roof', kind: 'roof', bodyId: mint.id, z: mintTray },
			{ id: 'mint-parapet', kind: 'parapet', bodyId: mint.id, z: mintBounds[5] },
			{ id: 'yellow-roof', kind: 'roof', bodyId: yellow.id, z: yellowTray },
			{ id: 'yellow-parapet', kind: 'parapet', bodyId: yellow.id, z: yb[5] },
			{ id: 'stair-landing', kind: 'landing', z: stair.rise },
			{ id: 'door-threshold', kind: 'threshold', bodyId: mint.id, z: mintDoor[4] }
		]
	};
	return { scene, geometry };
}

export const buildArmK: PilotArmBuilder = (variant) => {
	const { scene, geometry } = buildCopy(variant, variant === 'seed-2' ? 2 : 1);
	return variant === 'mirrored'
		? { scene: mirrorScene(scene), geometry: mirrorGeometry(geometry) }
		: { scene, geometry };
};
