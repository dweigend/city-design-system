import { bodyDefaults } from '../../../config/house';
import { convexHull, scaled, sum, type Vec2, type Vec3 } from '../../core/geometry';
import { createShapedOutline, houseDressStyles, readHouseScale } from '../../domain/house-dress';
import { buildFreeBody, buildRibbonBody, worldBodyFrame } from '../../domain/module-body';
import { collidesWithBodies, intersectsBody, readBodySolids } from './body-collision';
import type { BodySite } from './body-site';
import { readBodyFootprint, type BodyRegistry, type PlacedBody } from './body-state';
import { readRotation, up, worldEast, worldNorth } from './body-transform';
import type { BodyId, HouseDocument, MassOptions, Port, SkipReason } from './contract';
import { readMassPosition, readMassSize } from './mass-placement';
import { fitsSitePlan, placeSiteMass } from './site-placement';
import { readPortSide, type ResolvedTarget } from './targets';

type MassInput = Readonly<{
	body: BodyId;
	options: MassOptions;
	house: HouseDocument;
	site: BodySite;
	entries: BodyRegistry;
	targets: readonly ResolvedTarget[];
	user: boolean;
}>;

function readMassProfile(
	type: MassOptions['type'],
	dimensions: Vec3,
	insetM: number,
	roundShare: number
) {
	const [width, depth] = dimensions;
	const rectangle: readonly Vec2[] = /* Exact arithmetic: rectangle starts at its origin. */ [
		[0, 0],
		[width, 0],
		[width, depth],
		[0, depth]
	];
	const shape = type === 'ribbon' || type === 'basement' ? 'box' : type;
	if (!Number.isFinite(insetM) || insetM < 0 || insetM + insetM >= Math.min(width, depth))
		throw new RangeError('Mass inset exhausts its footprint');
	const outline = createShapedOutline(shape, rectangle, insetM, roundShare);
	return convexHull(outline).map(([east, north]): Vec2 => [
		Math.max(0, Math.min(1, east / width)),
		Math.max(0, Math.min(1, north / depth))
	]);
}

function buildMassBody(
	placed: Omit<PlacedBody, 'module'>,
	bearing: 'ground' | 'attached',
	yaw: number
) {
	const { id: body, pose, dimensions, profile } = placed;
	const frame = { ...worldBodyFrame, originM: pose.origin, yawRad: yaw };
	if (placed.type !== 'ribbon')
		return buildFreeBody(
			{
				body,
				frame: frame.frame,
				originM: worldBodyFrame.originM,
				sizeM: dimensions,
				profile,
				bearing
			},
			frame
		);
	return buildMassRibbon(placed, frame, bearing);
}

function buildMassRibbon(
	placed: Omit<PlacedBody, 'module'>,
	frame: typeof worldBodyFrame,
	bearing: 'ground' | 'attached'
) {
	const {
		id: body,
		pose,
		dimensions: [width, depth, height],
		profile
	} = placed;
	const east = profile.map(([fraction]) => fraction * width);
	const north = profile.map(([, fraction]) => fraction * depth);
	const eastStart = Math.min(...east);
	const eastEnd = Math.max(...east);
	const northStart = Math.min(...north);
	const ribbonWidth = eastEnd - eastStart;
	const thicknessM = Math.min(ribbonWidth, height) * bodyDefaults.bodyRibbonThicknessRatio;
	const halfStock = thicknessM / 2;
	// The ramp occupies the middle half of the section and rises halfway to the roof.
	const landing = /* Exact arithmetic: one quarter of the ribbon width. */ ribbonWidth / 4;
	const rampTop = /* Exact arithmetic: half the ribbon height. */ height / 2;
	return buildRibbonBody(
		{
			body,
			frame: frame.frame,
			widthM: Math.max(...north) - northStart,
			thicknessM,
			bearing,
			pathM: [
				[eastStart, halfStock],
				[eastStart + landing, halfStock],
				[eastEnd - landing, rampTop],
				[eastEnd - landing, height - halfStock],
				[eastEnd, height - halfStock]
			],
			uses: ['floor', 'ramp', 'wall', 'roof']
		},
		{ ...frame, originM: sum(frame.originM, scaled(pose.north, northStart)) }
	);
}

function readAttachmentFields(
	options: MassOptions,
	targets: readonly ResolvedTarget[],
	site: BodySite,
	center: Vec3
) {
	const { on, through = [] } = options;
	if (on) {
		const attachedSide = on.includes('.') ? readPortSide(on as Port) : undefined;
		return { hostId: targets[0]?.body, attachedSide, through };
	}
	if (through.length && center[2] > site.datumZ + bodyDefaults.bodyCollisionToleranceM) {
		const lowest = targets.find(
			({ placed }) =>
				Math.abs(placed.pose.origin[2] - center[2]) <= bodyDefaults.bodyCollisionToleranceM
		);
		return { hostId: lowest?.body, attachedSide: 'west' as const, through };
	}
	return { through };
}

function checkMassDimensions(stories: number, dimensions: Vec3) {
	if (
		!Number.isSafeInteger(stories) ||
		stories <= 0 ||
		!dimensions.every((dimension) => Number.isFinite(dimension) && dimension > 0)
	)
		throw new RangeError('Mass needs positive dimensions and an integral story count');
}

function buildMass(input: MassInput): PlacedBody {
	const { body: id, options, house, site, targets } = input;
	const { stories, size } = readMassSize(
		options,
		house.inputs.width,
		site.storyHeightM,
		targets[0]?.placed
	);
	const style = houseDressStyles[house.style].roles[options.role];
	const fills = readHouseScale(site.areaM2) === 'large' ? style.large.fill : style.fill.types;
	const type = input.user ? options.type : (fills[0] ?? options.type);
	const profile = readMassProfile(
		type,
		size,
		options.insetM ?? 0,
		style.fill.roundShareRatio || bodyDefaults.bodyRoundShareRatio
	);
	const { center, yaw, heightM } = readMassPosition(options, { size, profile }, site, targets);
	const [width, depth] = size;
	const dimensions: Vec3 = [width, depth, heightM];
	checkMassDimensions(stories, dimensions);
	const turn = readRotation({ yaw });
	const east = turn(worldEast);
	const north = turn(worldNorth);
	const origin = sum(center, sum(scaled(east, -width / 2), scaled(north, -depth / 2)));
	const bodyProperties = {
		id,
		role: options.role,
		type,
		slot: style.slots.body[0] ?? 'body',
		stories: options.through?.length ? Math.ceil(heightM / site.storyHeightM) : stories,
		dimensions,
		profile,
		pose: { origin, east, north, up },
		...readAttachmentFields(options, targets, site, center)
	};
	const bearing =
		options.on || center[2] > site.datumZ + bodyDefaults.bodyCollisionToleranceM
			? 'attached'
			: 'ground';
	return { ...bodyProperties, module: buildMassBody(bodyProperties, bearing, yaw) };
}

function fitsThroughTargets(placed: PlacedBody, targets: readonly ResolvedTarget[]) {
	const pieces = readBodySolids(placed);
	return targets.every(
		({ body, placed: target }) =>
			!placed.through.includes(body) || pieces.some((piece) => intersectsBody(piece, target))
	);
}

function fitMass(candidate: PlacedBody, { options, site, entries, targets, user }: MassInput) {
	if (user && !targets.length && options.offsetM === undefined)
		return placeSiteMass(candidate, site, entries) ?? 'collision';
	if (!targets.length && !fitsSitePlan(readBodyFootprint(candidate), site)) return 'no-fit';
	if (collidesWithBodies(candidate, entries)) return 'collision';
	return fitsThroughTargets(candidate, targets) ? candidate : 'no-fit';
}

export function applyMass(input: MassInput): PlacedBody | SkipReason {
	try {
		return fitMass(buildMass(input), input);
	} catch (error) {
		if (error instanceof RangeError) return 'no-fit';
		throw error;
	}
}
