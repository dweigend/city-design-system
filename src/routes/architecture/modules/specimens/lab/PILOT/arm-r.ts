import type { Vec2, Vec3 } from '$lib/core/geometry';
import { arc, Builder, cross, dot, type Look } from '../../../lab/kit';
import {
	boundsOf,
	box,
	carveVolume,
	emitWeldedSolid,
	hullGlass,
	PILOT_CAMERA,
	PILOT_LOOKS,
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
	roseCapLevel: 3,
	roseBayCount: 1,
	roseBayUnits: 8,
	roseDepthUnits: 12,
	towerPlanUnits: { width: 4, frontProjection: 3, rearReach: 4 },
	mintPlanUnits: { width: 6, depth: 6 },
	mintMinCapLevel: 3,
	handedness: 1,
	layoutSeed: 1
};

const styleConfig = {
	storeyHeightM: 3,
	gridStepM: 0.75,
	entranceRiseExtraM: 0.75,
	parapetThicknessUnits: 1,
	shadowGapUnits: 1,
	seatDropUnits: 1,
	portholeRadiusM: 0.375,
	portholeRimM: 0.055,
	stairWidthM: 1.5,
	maxRiserM: 0.19,
	railHeightM: 0.75,
	railSectionM: 0.025,
	railPostPitchMaxM: 0.32,
	studioMullions: 3,
	studioBarM: 0.045,
	revealBacksetM: 0.02,
	glassSetbackM: 0.02
};

const layoutConfig = {
	boxWidthUnits: 4,
	boxDepthUnits: 4,
	boxFrontOffsetUnits: 4,
	doorRiseUnits: 3,
	stairApproachUnits: 3,
	curveQuarterSegments: 12
};

const variantConfig: Partial<
	Record<
		VariantId,
		Partial<
			typeof houseConfig & {
				widthScale: number;
				entryShift: number;
			}
		>
	>
> = {
	'storeys-minus1': { roseCapLevel: houseConfig.roseCapLevel - 1 },
	'storeys-plus1': { roseCapLevel: houseConfig.roseCapLevel + 1 },
	'width-0.8': { widthScale: 0.8 },
	'width-1.4': { widthScale: 1.4 },
	'extra-bay': { roseBayCount: houseConfig.roseBayCount + 1 },
	'tall-entrance': { entryShift: styleConfig.entranceRiseExtraM },
	mirrored: { handedness: -1 },
	'seed-2': { layoutSeed: houseConfig.layoutSeed + 1 }
};

const focusConfig = { marginM: 1.5 };
const groundZ = 0;
const frontY = 0;
const up: Vec3 = [0, 0, 1];
const midpoint = (a: number, b: number) => (a + b) / 2;

function deriveLayout(variant: VariantId) {
	const facts = { ...houseConfig, widthScale: 1, entryShift: 0, ...variantConfig[variant] };
	const g = styleConfig.gridStepM;
	const u = facts.widthScale * g;
	const level = (k: number) =>
		k === 0 ? groundZ : k * styleConfig.storeyHeightM + facts.entryShift;
	const tray = (capIndex: number) => level(capIndex - 1 / 2);
	const roseBayPitch = facts.roseBayUnits * u;
	const roseEast = facts.roseBayCount * roseBayPitch;
	const towerEast = roseEast + facts.towerPlanUnits.width * u;

	return {
		facts,
		g,
		u,
		level,
		tray,
		roseBayPitch,
		roseEast,
		towerEast,
		mintEast: towerEast + facts.mintPlanUnits.width * u,
		towerFront: frontY - facts.towerPlanUnits.frontProjection * g,
		towerRear: facts.towerPlanUnits.rearReach * g,
		plinthZ: level(1 / 2),
		thresholdZ: level(1),
		roseCap: facts.roseCapLevel,
		towerCap: facts.roseCapLevel + 1,
		mintCap: Math.max(facts.mintMinCapLevel, facts.roseCapLevel),
		boxCap: facts.roseCapLevel + 1 / 2
	};
}

type Layout = ReturnType<typeof deriveLayout>;
type Interval = readonly [number, number];
type Frame = { face: '-y' | '-x'; plane: number; depth: number };
type Curve = { shape: 'round' | 'arch'; radius: number; centerZ: number };
type ApertureTag = TaggedOpening & Required<Pick<TaggedOpening, 'bayAxisCoord'>>;
type Aperture = { tag: ApertureTag; frame: Frame; curve?: Curve };
const planBounds = ([x0, x1, y0, y1]: Box3) => [x0, x1, y0, y1] as const;

function faceBox(
	frame: Frame,
	across: Interval,
	height: Interval,
	depth: Interval = [0, frame.depth]
): Box3 {
	const normal: Interval = [frame.plane + depth[0], frame.plane + depth[1]];
	return frame.face === '-y'
		? box(...across, ...normal, ...height)
		: box(...normal, ...across, ...height);
}

function aperture(
	hostId: string,
	name: string,
	kind: TaggedOpening['kind'],
	frame: Frame,
	bay: Interval,
	across: Interval,
	height: Interval,
	extra: Pick<TaggedOpening, 'thresholdZ' | 'repetitionGroup'> = {},
	curve?: Curve
): Aperture {
	return {
		frame,
		curve,
		tag: {
			id: name,
			hostId,
			kind,
			face: frame.face,
			bounds: faceBox(frame, across, height),
			bayAxisCoord: midpoint(...bay),
			bayWidthM: bay[1] - bay[0],
			axisKind: frame.face === '-y' ? 'x' : 'y',
			...extra
		}
	};
}

function createEmitter(b: Builder, layout: Layout) {
	const sign = layout.facts.handedness;
	const mapX = (x: number) => (sign === 1 ? x : layout.mintEast - x);
	const point = ([x, y, z]: Vec3): Vec3 => [mapX(x), y, z];
	const vector = ([x, y, z]: Vec3): Vec3 => [sign * x, y, z];
	const bounds = ([x0, x1, y0, y1, z0, z1]: Box3) =>
		box(Math.min(mapX(x0), mapX(x1)), Math.max(mapX(x0), mapX(x1)), y0, y1, z0, z1);

	function extrude(
		profile: readonly Vec2[],
		origin: Vec3,
		along: Vec3,
		inward: Vec3,
		depth: number,
		finish: Look
	) {
		const axis = vector(along);
		const normal = vector(inward);
		const area = profile.reduce((sum, [x, z], i) => {
			const [nx, nz] = profile[(i + 1) % profile.length];
			return sum + x * nz - z * nx;
		}, 0);
		// Keep the first point as the fan origin of corner profiles.
		const [first, ...rest] = profile;
		const vertices =
			area * dot(cross(axis, up), normal) > 0 ? [...profile] : [first, ...rest.reverse()];
		b.extrude(vertices, point(origin), axis, up, normal, depth, finish);
	}

	return {
		point,
		bounds,
		extrude,
		faceProfile(
			frame: Frame,
			profile: readonly Vec2[],
			start: number,
			depth: number,
			finish: Look
		) {
			const yFace = frame.face === '-y';
			extrude(
				profile,
				yFace ? [0, frame.plane + start, 0] : [frame.plane + start, 0, 0],
				yFace ? [1, 0, 0] : [0, 1, 0],
				yFace ? [0, 1, 0] : [1, 0, 0],
				depth,
				finish
			);
		},
		box(volume: Box3, finish: Look) {
			b.box(...bounds(volume), finish);
		},
		solid(volume: Solid) {
			emitWeldedSolid(b, { ...volume, boxes: volume.boxes.map(bounds) });
		},
		opening(tag: ApertureTag): TaggedOpening {
			return {
				...tag,
				bounds: bounds(tag.bounds),
				face: tag.face === '-x' && sign === -1 ? '+x' : tag.face,
				bayAxisCoord: tag.axisKind === 'x' ? mapX(tag.bayAxisCoord) : tag.bayAxisCoord
			};
		}
	};
}

type Emitter = ReturnType<typeof createEmitter>;

function emitCurvedReveal(draw: Emitter, opening: Aperture, finish: Look): Box3[] {
	const { frame, tag, curve } = opening;
	if (!curve) return [];
	const { radius, centerZ, shape } = curve;
	const center = tag.bayAxisCoord;
	const quarter = arc(radius, layoutConfig.curveQuarterSegments, 0, Math.PI / 2);
	const occupied: Box3[] = [];
	for (const sx of [-1, 1]) {
		for (const sz of shape === 'round' ? [-1, 1] : [1]) {
			const corner: Vec2 = [center + sx * radius, centerZ + sz * radius];
			const edge = quarter.map(([x, z]): Vec2 => [center + sx * x, centerZ + sz * z]);
			draw.faceProfile(frame, [corner, ...edge], 0, frame.depth, { ...finish, edge: false });
			for (let i = 1; i < edge.length; i++) {
				const [x0, z0] = edge[i - 1];
				const [, z1] = edge[i];
				// Box tags retain the fully occupied part of each curved corner strip.
				if (x0 !== corner[0]) {
					occupied.push(
						faceBox(
							frame,
							[Math.min(x0, corner[0]), Math.max(x0, corner[0])],
							[Math.min(z0, z1), Math.max(z0, z1)]
						)
					);
				}
			}
		}
	}
	return occupied;
}

function emitBody(
	draw: Emitter,
	body: Solid,
	role: TaggedBody['role'],
	cuts: Box3[] = [],
	openings: Aperture[] = [],
	support: Pick<TaggedBody, 'parentId' | 'relation'> = {}
): TaggedBody {
	const carved = carveVolume(body, ...cuts, ...openings.map(({ tag }) => tag.bounds));
	draw.solid(carved);
	const revealBoxes = openings.flatMap((opening) => emitCurvedReveal(draw, opening, body.look));
	return {
		id: body.id,
		role,
		...support,
		bounds: draw.bounds(boundsOf(body.boxes)),
		boxes: [...carved.boxes, ...revealBoxes].map(draw.bounds)
	};
}

function emitStudio(draw: Emitter, { frame, tag }: Aperture) {
	const [x0, x1, , , z0, z1] = tag.bounds;
	const { studioBarM: bar, studioMullions, glassSetbackM, revealBacksetM } = styleConfig;
	const count = studioMullions + 1;
	const back = frame.depth - revealBacksetM;
	draw.box(faceBox(frame, [x0, x1], [z0, z1], [back, frame.depth]), PILOT_LOOKS.charcoal);
	const glass = back - glassSetbackM;
	draw.box(faceBox(frame, [x0, x1], [z0, z1], [glass - revealBacksetM, glass]), hullGlass);
	const xPitch = (x1 - x0 - bar) / count;
	const zPitch = (z1 - z0 - bar) / count;
	for (let i = 0; i <= count; i++) {
		const x = x0 + i * xPitch;
		const z = z0 + i * zPitch;
		draw.box(faceBox(frame, [x, x + bar], [z0, z1], [0, bar]), PILOT_LOOKS.white);
		for (let j = 0; j < count; j++) {
			const left = x0 + j * xPitch + bar;
			draw.box(
				faceBox(frame, [left, x0 + (j + 1) * xPitch], [z, z + bar], [0, bar]),
				PILOT_LOOKS.white
			);
		}
	}
}

function emitCurvedFitting(draw: Emitter, { tag, frame, curve }: Aperture) {
	if (!curve) return;
	const { shape, radius, centerZ } = curve;
	const { revealBacksetM: thickness, glassSetbackM, portholeRimM } = styleConfig;
	const center = tag.bayAxisCoord;
	const semicircle = (r: number, side: number) =>
		arc(r, 2 * layoutConfig.curveQuarterSegments, 0, Math.PI).map(([x, z]): Vec2 => [
			center + side * x,
			centerZ + side * z
		]);
	const round = (r: number) => [
		...semicircle(r, 1).slice(0, -1),
		...semicircle(r, -1).slice(0, -1)
	];
	const back = frame.depth - thickness;
	if (shape === 'arch') {
		const [x0, x1, , , sillZ] = tag.bounds;
		draw.faceProfile(
			frame,
			[...semicircle(radius, 1), [x0, sillZ], [x1, sillZ]],
			back,
			thickness,
			PILOT_LOOKS.charcoal
		);
		return;
	}
	const outer = round(radius);
	const inner = round(radius - portholeRimM);
	for (let i = 0; i < outer.length; i++) {
		const j = (i + 1) % outer.length;
		draw.faceProfile(frame, [outer[i], outer[j], inner[j], inner[i]], 0, thickness, {
			...PILOT_LOOKS.white,
			edge: false
		});
	}
	draw.faceProfile(frame, outer, back, thickness, PILOT_LOOKS.charcoal);
	draw.faceProfile(frame, inner, back - glassSetbackM - thickness, thickness, PILOT_LOOKS.dark);
}

function makeOpenings(layout: Layout) {
	const {
		facts,
		g,
		u,
		level,
		tray,
		roseBayPitch,
		roseEast,
		towerEast,
		mintEast,
		towerFront,
		towerRear,
		plinthZ,
		thresholdZ,
		roseCap,
		towerCap,
		mintCap
	} = layout;
	const { revealBacksetM, portholeRadiusM: radius } = styleConfig;
	const front = (plane: number, intervals = 1): Frame => ({
		face: '-y',
		plane,
		depth: intervals * g - revealBacksetM
	});
	const west: Frame = { face: '-x', plane: roseEast, depth: u - revealBacksetM };

	const studio = Array.from({ length: facts.roseBayCount }, (_, i) => {
		const left = i * roseBayPitch;
		const right = left + roseBayPitch;
		return aperture(
			'rose',
			`studio-${i + 1}`,
			'window',
			front(frontY),
			[left, right],
			[left + u, right - u],
			[plinthZ + 2 * g, tray(roseCap)],
			{ repetitionGroup: 'studio' }
		);
	});

	const portholes = (frame: Frame, bay: Interval, group: string) => {
		const axis = midpoint(...bay);
		return Array.from({ length: roseCap }, (_, j) => {
			const centerZ = level(1 + 1 / 2 + j) + g / 2;
			return aperture(
				'navy',
				`${group}-${j + 1}`,
				'porthole',
				frame,
				bay,
				[axis - radius, axis + radius],
				[centerZ - radius, centerZ + radius],
				{ repetitionGroup: group },
				{ shape: 'round', radius, centerZ }
			);
		});
	};
	const towerSlot = aperture(
		'navy',
		'tower-slot',
		'window',
		west,
		[frontY, towerRear],
		[frontY + g, towerRear - g],
		[level(roseCap) + g, level(towerCap) - g]
	);

	const mintBay = [towerEast, mintEast] as const;
	const jambs = [towerEast + 2 * u, mintEast - 2 * u] as const;
	const doorTop = thresholdZ + layoutConfig.doorRiseUnits * g;
	const archRadius = (jambs[1] - jambs[0]) / 2;
	const door = aperture(
		'mint',
		'entry',
		'door',
		front(frontY),
		mintBay,
		jambs,
		[thresholdZ, doorTop],
		{ thresholdZ },
		{ shape: 'arch', radius: archRadius, centerZ: doorTop - archRadius }
	);
	const loggias = Array.from({ length: mintCap - 2 }, (_, i) => {
		const bottom = level(i + 2);
		return aperture(
			'mint',
			`loggia-${i + 1}`,
			'loggia',
			front(frontY, 2),
			mintBay,
			[towerEast + u, mintEast - u],
			[bottom, bottom + 2 * g],
			{ repetitionGroup: 'loggia' }
		);
	});
	const boxBay = [2 * u, (2 + layoutConfig.boxWidthUnits) * u] as const;
	const boxFront = (layoutConfig.boxFrontOffsetUnits + facts.layoutSeed) * g;
	const boxSlot = aperture(
		'roof-box',
		'roof-box-slot',
		'window',
		front(boxFront),
		boxBay,
		[boxBay[0] + u, boxBay[1] - u],
		[level(roseCap) - g, level(roseCap)]
	);

	return {
		studio,
		tower: [
			...portholes(front(towerFront), [roseEast, towerEast], 'tower-front'),
			...portholes(west, [towerFront, frontY], 'tower-west'),
			towerSlot
		],
		towerSlot,
		mint: [door, ...loggias],
		boxSlot,
		door,
		jambs,
		boxBay,
		boxFront
	};
}

function emitGuard(
	draw: Emitter,
	tail: number,
	head: number,
	end: number,
	outer: number,
	inner: number,
	rise: number,
	riserCount: number
) {
	const { railHeightM: h, railSectionM: s, railPostPitchMaxM } = styleConfig;
	const steel = PILOT_LOOKS.steel;
	const grade = (t: number) => groundZ + t * (rise - groundZ);
	draw.extrude(
		[
			[tail, groundZ + h - s],
			[head, rise + h - s],
			[head, rise + h],
			[tail, groundZ + h]
		],
		[0, outer - s, 0],
		[1, 0, 0],
		[0, 1, 0],
		s,
		steel
	);

	function posts(start: number, end: number, emit: (p: Interval, t: number) => void) {
		const count = Math.ceil((end - start) / railPostPitchMaxM);
		for (let i = 0; i <= count; i++) {
			const t = i / count;
			const p = start + t * (end - start);
			emit([Math.max(start, p - s / 2), Math.min(end, p + s / 2)], t);
		}
	}
	posts(tail, head, (x, t) => {
		const treadZ = grade(Math.floor(t * riserCount) / riserCount);
		draw.box(
			box(...x, outer - s, outer, Math.max(groundZ, treadZ - s), grade(t) + h - s / 2),
			steel
		);
	});
	draw.box(box(head, end, outer - s, outer, rise + h - s, rise + h), steel);
	posts(head, end, (x) => draw.box(box(...x, outer - s, outer, rise - s, rise + h - s), steel));

	for (const [x, start] of [
		[[end, end + s], outer - s],
		[[head - s, head], inner]
	] as const) {
		draw.box(box(...x, start, frontY, rise + h - s, rise + h), steel);
		posts(Math.max(start, outer), frontY, (y) =>
			draw.box(box(...x, ...y, rise - s, rise + h - s), steel)
		);
	}
}

function buildCirculation(
	draw: Emitter,
	layout: Layout,
	door: Aperture,
	jambs: Interval
): TaggedConnector {
	const { u, roseEast, towerEast, mintEast, towerFront, thresholdZ } = layout;
	const tail = roseEast - layoutConfig.stairApproachUnits * u;
	const head = towerEast + u;
	const end = mintEast - u;
	const outer = towerFront - styleConfig.stairWidthM;
	const riserCount = Math.ceil(thresholdZ / styleConfig.maxRiserM);
	const treadRun = (head - tail) / riserCount;
	const riser = thresholdZ / riserCount;
	const treads = Array.from({ length: riserCount - 1 }, (_, step) => {
		const i = step + 1;
		return box(
			tail + i * treadRun,
			i + 1 === riserCount ? head : tail + (i + 1) * treadRun,
			outer,
			towerFront,
			groundZ,
			groundZ + i * riser
		);
	});
	const landing = box(head, end, outer, frontY, groundZ, thresholdZ);
	draw.solid(solid('entry-stair', PILOT_LOOKS.mustard, ...treads, landing));
	emitGuard(draw, tail, head, end, outer, towerFront, thresholdZ, riserCount);
	const groundTread = draw.bounds(box(tail, tail + treadRun, outer, towerFront, groundZ, groundZ));
	const sill = draw.bounds(box(...jambs, frontY, frontY, thresholdZ, thresholdZ));
	// Flight and landing form one connector. The sill is its intended contact.
	return {
		id: 'entry-stair',
		kind: 'stair',
		start: draw.point([tail, midpoint(outer, towerFront), groundZ]),
		end: draw.point([midpoint(...jambs), frontY, thresholdZ]),
		startTarget: { kind: 'ground', z: groundZ, xyBounds: planBounds(groundTread) },
		endTarget: { kind: 'door', id: door.tag.hostId, z: thresholdZ, xyBounds: planBounds(sill) }
	};
}

export function buildArmR(variant: VariantId = 'base'): PilotArmResult {
	const layout = deriveLayout(variant);
	const {
		facts,
		g,
		u,
		level,
		tray,
		roseEast,
		towerEast,
		mintEast,
		towerFront,
		towerRear,
		plinthZ,
		thresholdZ,
		roseCap,
		towerCap,
		mintCap,
		boxCap
	} = layout;
	const b = new Builder();
	const draw = createEmitter(b, layout);
	const openings = makeOpenings(layout);
	const { boxBay, boxFront, boxSlot, door, jambs } = openings;
	const { parapetThicknessUnits, shadowGapUnits, seatDropUnits, revealBacksetM } = styleConfig;

	function roofTray([x0, x1, y0, y1, , capZ]: Box3, capIndex: number, frontInset = 1): Box3 {
		return box(
			x0 + parapetThicknessUnits * u,
			x1 - parapetThicknessUnits * u,
			y0 + frontInset * parapetThicknessUnits * g,
			y1 - parapetThicknessUnits * g,
			tray(capIndex),
			capZ
		);
	}

	const rose = box(0, roseEast, frontY, facts.roseDepthUnits * g, plinthZ, level(roseCap));
	const navy = box(roseEast, towerEast, towerFront, towerRear, plinthZ, level(towerCap));
	const mint = box(
		towerEast,
		mintEast,
		frontY,
		facts.mintPlanUnits.depth * g,
		plinthZ,
		level(mintCap)
	);
	const plinth = [rose, navy, mint].map(([x0, x1, y0, y1]) =>
		box(x0, x1, y0, y1, groundZ, plinthZ)
	);
	const seatZ = tray(roseCap) - seatDropUnits * g;
	const boxRear = boxFront + layoutConfig.boxDepthUnits * g;
	const roofBox = box(...boxBay, boxFront, boxRear, seatZ, level(boxCap));
	const seat = box(
		boxBay[0] - shadowGapUnits * u,
		boxBay[1] + shadowGapUnits * u,
		boxFront - shadowGapUnits * g,
		boxRear + shadowGapUnits * g,
		seatZ,
		tray(roseCap)
	);
	const onPlinth = { parentId: 'plinth', relation: 'rests-on' } as const;

	const bodies = [
		emitBody(draw, solid('plinth', PILOT_LOOKS.concrete, ...plinth), 'plinth'),
		emitBody(
			draw,
			solid('rose', PILOT_LOOKS.rose, rose),
			'main',
			[roofTray(rose, roseCap), seat],
			openings.studio,
			onPlinth
		),
		emitBody(
			draw,
			solid('navy', PILOT_LOOKS.navy, navy),
			'tower',
			[roofTray(navy, towerCap)],
			openings.tower,
			onPlinth
		),
		emitBody(
			draw,
			solid('mint', PILOT_LOOKS.mint, mint),
			'wing',
			[roofTray(mint, mintCap, 2)],
			openings.mint,
			onPlinth
		),
		emitBody(
			draw,
			solid('roof-box', PILOT_LOOKS.mustard, roofBox),
			'roof-box',
			[roofTray(roofBox, boxCap)],
			[boxSlot],
			{ parentId: 'rose', relation: 'inserted-in' }
		)
	];
	for (const studio of openings.studio) emitStudio(draw, studio);
	for (const opening of [...openings.tower, door]) emitCurvedFitting(draw, opening);
	for (const slot of [openings.towerSlot, boxSlot]) {
		const { frame, tag } = slot;
		const [x0, x1, y0, y1, z0, z1] = tag.bounds;
		draw.box(
			faceBox(
				frame,
				frame.face === '-x' ? [y0, y1] : [x0, x1],
				[z0, z1],
				[frame.depth - revealBacksetM, frame.depth]
			),
			PILOT_LOOKS.charcoal
		);
	}

	const stair = buildCirculation(draw, layout, door, jambs);
	const roofLevels: [string, number][] = [
		['rose', roseCap],
		['navy', towerCap],
		['mint', mintCap],
		['roof-box', boxCap]
	];
	const datums = roofLevels.flatMap(([bodyId, cap]): TaggedDatum[] => [
		{ id: `${bodyId}-tray`, kind: 'roof', z: tray(cap), bodyId },
		{ id: `${bodyId}-cap`, kind: 'parapet', z: level(cap), bodyId }
	]);
	datums.push(
		{ id: 'entry-landing', kind: 'landing', z: thresholdZ },
		{ id: 'entry-threshold', kind: 'threshold', z: thresholdZ, bodyId: 'mint' }
	);

	return {
		scene: {
			id: 'pilot-r',
			title: 'House A · Arm R',
			drawables: b.parts,
			camera: PILOT_CAMERA,
			focus: b.bounds(focusConfig.marginM)
		},
		geometry: {
			arm: 'R',
			house: 'house-a',
			variant,
			// L1 uses this field as the datum pitch for variants on a uniform grid.
			storeyHeightM: styleConfig.storeyHeightM / 2,
			levelElevationsM: Array.from({ length: 2 * towerCap + 1 }, (_, i) => level(i / 2)),
			bodies,
			openings: [...openings.studio, ...openings.tower, ...openings.mint, boxSlot].map(({ tag }) =>
				draw.opening(tag)
			),
			connectors: [stair],
			datums,
			sourceFile: 'src/routes/architecture/modules/specimens/lab/PILOT/arm-r.ts'
		}
	};
}
