import { bodyDefaults } from '../../../config/house';
import { interpolation, scaled, sum, type Vec2, type Vec3 } from '../../core/geometry';
import {
	readBodyBounds,
	readBodyPoints,
	readPlacedBodies,
	type BodyRegistry,
	type PlacedBody
} from './body-state';
import type { BodySite } from './body-site';
import { readRotation } from './body-transform';
import type { MassOptions, Port, PortSide } from './contract';
import { readPortSide, readSideDirection, type ResolvedTarget } from './targets';

type MassSection = Readonly<{ size: Vec3; profile: readonly Vec2[] }>;

type MassPosition = Readonly<{ center: Vec3; yaw: number; heightM: number }>;
const midpoint = /* Exact arithmetic: center is halfway between extrema. */ 0.5;
const planZ = /* Exact arithmetic: a plan offset has no elevation. */ 0;

function readSiteCenter(
	options: MassOptions,
	site: BodySite,
	width: number,
	entries: BodyRegistry,
	user: boolean
): Vec3 {
	const turn = readRotation({ yaw: site.yaw });
	if (options.offsetM) return sum(site.center, turn([...options.offsetM, planZ]));
	const placed = readPlacedBodies(entries);
	if (!user || !placed.length) return site.center;
	const unturn = readRotation({ yaw: -site.yaw });
	const eastEdge = placed.reduce(
		(edge, body) =>
			readBodyPoints(body).reduce((extreme, point) => Math.max(extreme, unturn(point)[0]), edge),
		site.extent.max[0]
	);
	const [east] = unturn(site.center);
	// Leave half the annex width clear between the house edge and the new mass.
	return sum(site.center, turn([eastEdge - east + width, planZ, planZ]));
}

function readSideClearance({ size, profile }: MassSection, side: PortSide) {
	const axis = side === 'east' || side === 'west' ? 0 : 1;
	const outward = side === 'east' || side === 'north';
	const coordinates = profile.map((point) => point[axis]);
	const extent = outward
		? midpoint - Math.min(...coordinates)
		: Math.max(...coordinates) - midpoint;
	return extent * size[axis];
}

function readAttachment(
	host: ResolvedTarget,
	address: MassOptions['on'],
	section: MassSection
): MassPosition {
	const heightM = section.size[2];
	const { placed, port } = host;
	const extent = readBodyBounds(placed);
	const yaw = Math.atan2(placed.pose.east[1], placed.pose.east[0]);
	const [east, north] = interpolation(extent.min, extent.max, midpoint);
	if (!port) return { center: [east, north, extent.max[2]], yaw, heightM };
	const side = readPortSide(address as Port);
	const [portEast, portNorth, portZ] = port.frame.origin;
	if (side === 'top') return { center: [portEast, portNorth, portZ], yaw, heightM };
	if (side === 'bottom') return { center: [portEast, portNorth, portZ - heightM], yaw, heightM };
	const [outEast, outNorth] = scaled(port.frame.normal, readSideClearance(section, side));
	const [nominalEast, nominalNorth] = readSideDirection(placed, side);
	const seamYaw =
		Math.atan2(port.frame.normal[1], port.frame.normal[0]) - Math.atan2(nominalNorth, nominalEast);
	return {
		center: [portEast + outEast, portNorth + outNorth, extent.min[2]],
		yaw: yaw + seamYaw,
		heightM
	};
}

function readThroughPosition(base: MassPosition, targets: readonly ResolvedTarget[]): MassPosition {
	const extents = targets.map(({ placed }) => readBodyBounds(placed));
	const bottom = Math.min(...extents.map(({ min }) => min[2]));
	const top = Math.max(...extents.map(({ max }) => max[2]));
	const [east, north] = base.center;
	return { ...base, center: [east, north, bottom], heightM: top - bottom };
}

export function readMassPosition(
	options: MassOptions,
	section: MassSection,
	site: BodySite,
	entries: BodyRegistry,
	targets: readonly ResolvedTarget[],
	user: boolean
): MassPosition {
	const anchor = targets[0];
	if (anchor) {
		const attached = readAttachment(anchor, options.on, section);
		return options.through?.length ? readThroughPosition(attached, targets) : attached;
	}
	const [width, , heightM] = section.size;
	const [east, north] = readSiteCenter(options, site, width, entries, user);
	const baseZ = options.type === 'basement' ? site.datumZ - heightM : site.datumZ;
	return {
		center: [east, north, baseZ + (options.elevationM ?? 0)],
		yaw: site.yaw,
		heightM
	};
}

function isSecondaryMass({ role, through, on }: MassOptions) {
	return (
		role === 'annex' || Boolean(through?.length) || (role === 'wing' && Boolean(on?.includes('.')))
	);
}

export function readMassSize(
	options: MassOptions,
	houseWidth: number,
	storyHeightM: number,
	target?: PlacedBody
): { stories: number; size: Vec3 } {
	const targetWidth = target?.dimensions[0] ?? houseWidth;
	const ratio = isSecondaryMass(options) ? bodyDefaults.bodyAnnexWidthRatio : 1;
	const width = options.width ?? targetWidth * ratio;
	const stories = options.stories ?? 1;
	return { stories, size: [width, options.depth ?? width, stories * storyHeightM] };
}
