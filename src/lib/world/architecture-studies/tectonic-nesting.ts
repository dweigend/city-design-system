import { defaults } from '../../../config/tectonic-studies';
import type { Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import {
	bodyPlacementDefaults,
	buildBodyFrame,
	buildShell,
	fitModuleBody,
	readShellExit,
	worldBodyFrame
} from '../../domain/module-body';
import { readGridBodies, readGridPort } from './tectonic-grid';
import { east, half, hollow, openingRim, origin, south, ground, xAxis } from './tectonic-parts';
import type { TectonicRecipe } from './tectonic-run';
import type { TectonicSite } from './tectonic-site';

const homeBay = /* Exact arithmetic: integer plan address for the inner house. */ [0, 0] as const;
const wingBay = /* Exact arithmetic: attached wing starts at the east face of the home bay. */ [
	2, 0
] as const;
const annexBay = /* Exact arithmetic: annex immediately south of the entrance bay. */ [
	0, -1
] as const;
const annex = 'inner-court-house';
const shellFacets = /* Exact arithmetic: rectangular shell has four edges. */ 4;
const room = 'inner-house';
const wing = 'penetrating-room';
const envelope = 'outer-house';

export function nestedHouse(
	site: TectonicSite,
	variation: number,
	penetrates: boolean
): TectonicRecipe {
	const storey = site.addressSpace.sizing.levelHeightM;
	const occupancy = new Map([
		[site.cell(homeBay, ground), room],
		[site.cell(annexBay, ground), annex],
		[site.cell(wingBay, ground), wing]
	]);
	const widthRatio = (defaults.portalM * variation) / defaults.tectonicCellM;
	const heightRatio = defaults.portalM / storey;
	const frame = {
		frame: 'outer-house-frame',
		parent: 'world',
		pivotM: origin,
		offsetM: origin,
		yawRad: defaults.shellYawRad
	};
	const placements = [
		{ ...bodyPlacementDefaults, body: room },
		{ ...bodyPlacementDefaults, body: annex },
		{
			...bodyPlacementDefaults,
			body: wing,
			fill: [penetrates ? bodyPlacementDefaults.fill[0] : half, widthRatio, heightRatio] as const
		}
	];
	const shell = {
		body: envelope,
		core: [room, annex] as const,
		frame: frame.frame,
		offsetM: penetrates ? defaults.shellOffsetM : defaults.pocketShellOffsetM,
		thicknessM: defaults.foldedWallM,
		facets: shellFacets,
		rimM: defaults.shellRimM
	};
	const nominal = readGridBodies(site, occupancy);
	const points = placements.slice(0, -1).map((placement) =>
		fitModuleBody(
			required(
				nominal.find(({ id }) => id === placement.body),
				placement.body
			),
			placement
		).patches.flatMap(({ inset }) => inset)
	);
	const pose = buildBodyFrame(frame, worldBodyFrame);
	const resolved = buildShell(shell, points, pose, origin[2]);
	const anchor = readGridPort(site, occupancy, room, homeBay, ground, east);
	const center = [defaults.tectonicCellM, defaults.tectonicCellM * half, storey * half] as const;
	const separation = defaults.portalM * variation * half;
	const exit = required(
		readShellExit(
			resolved,
			pose,
			[
				[center[0], center[1] - separation, center[2]],
				[center[0], center[1] + separation, center[2]]
			],
			xAxis
		),
		'outward shell plate'
	);
	const courtPort = readGridPort(site, occupancy, annex, annexBay, ground, south);
	const aperture = required(
		nominal.find(({ id }) => id === annex)?.ports.find(({ socket }) => socket === courtPort.socket),
		courtPort.socket
	);
	const [x0, y0, z0] = aperture.frame.origin;
	const entryWidth = defaults.portalM * variation;
	const entryCenterZ = z0 - (penetrates ? defaults.edgeMarginM : ground);
	const entry = annexRecess(
		'calibrated-inner-entry',
		courtPort.socket,
		[x0, entryCenterZ],
		y0,
		entryWidth,
		defaults.portalM,
		true
	);
	const slotHeight = defaults.pilotSlotM;
	const loggia = annexRecess(
		'inner-loggia',
		courtPort.socket,
		[
			x0 - defaults.pilotJambM * half,
			entryCenterZ + defaults.portalM * half + defaults.edgeMarginM + slotHeight * half
		],
		y0,
		entryWidth + defaults.pilotJambM,
		slotHeight,
		false
	);
	return {
		occupancy,
		bodyFrames: [frame],
		bodyPlacements: placements,
		bodyShells: [shell],
		bodyInserts: [
			{
				guest: wing,
				mode: penetrates ? 'pierce' : 'sink',
				depthM: defaults.recessM,
				clearanceM: origin[0],
				hosts: [
					{ body: room, face: anchor.socket },
					...(penetrates ? [{ body: envelope, face: exit.face }] : [])
				]
			}
		],
		bodyOperations: penetrates ? [entry, loggia] : [entry]
	};
}

function annexRecess(
	id: string,
	face: string,
	center: readonly [number, number],
	y: number,
	width: number,
	height: number,
	arch: boolean
) {
	const rimM = openingRim(center, width, height, arch).map(([x, z]): Vec3 => [x, y, z]);
	return hollow(id, {
		body: annex,
		kind: 'recess',
		cut: { mode: 'sink', face, rimM, marginM: defaults.edgeMarginM, depthM: defaults.recessM }
	});
}
