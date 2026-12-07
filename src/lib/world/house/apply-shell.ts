import { bodyDefaults } from '../../../config/house';
import { crossProduct, dotProduct, sum, type Vec3 } from '../../core/geometry';
import {
	bandShellDepthM,
	bodyShellRanges,
	bodyShellThicknessM,
	buildShell,
	createBandShell,
	createTensileSail,
	worldBodyFrame
} from '../../domain/module-body';
import { readBodyBounds, readBodyPoints, type FittedShell, type PlacedBody } from './body-state';
import { up } from './body-transform';
import type { Port, ShellOptions, SkipReason } from './contract';
import { readCutFace } from './cut-profile';
import { readPortSide } from './targets';
import { readPlateShell, readSurveyedShell } from './shell-faces';

function readBandEdge(placed: PlacedBody, options: ShellOptions) {
	const side = options.on?.includes('.') ? readPortSide(options.on as Port) : 'south';
	const facade = readCutFace(placed, side);
	if (!facade || side === 'top' || side === 'bottom')
		throw new RangeError('Band needs a facade side');
	const tangent = crossProduct(up, facade.normal);
	const lowEdge = facade.inset.toSorted((first, second) => first[2] - second[2]).slice(0, 2);
	const [start, end] = lowEdge.toSorted(
		(first, second) => dotProduct(first, tangent) - dotProduct(second, tangent)
	);
	return [start, end] as const;
}

function readBandShell(id: string, placed: PlacedBody, options: ShellOptions, depthM: number) {
	const { max } = readBodyBounds(placed);
	const [start, end] = readBandEdge(placed, options);
	const bandHeightM = options.bandHeightM ?? bodyDefaults.bodyBandHeightM;
	const pitchM = options.pitchM ?? bodyDefaults.bodyBandPitchM;
	const available = max[2] - Math.max(start[2], end[2]);
	const bandCount = options.bandCount ?? Math.max(1, Math.floor(available / pitchM));
	if ((bandCount - 1) * pitchM + bandHeightM > available)
		throw new RangeError('Bands exceed the body height');
	const rise: Vec3 = /* Exact arithmetic: grip is lifted along Z by half of one course. */ [
		0,
		0,
		bandHeightM / 2
	];
	return createBandShell({
		id,
		bandCount,
		depthM,
		bandHeightM,
		pitchM,
		grips: [
			{ id: 'start', position: sum(start, rise) },
			{ id: 'end', position: sum(end, rise) }
		]
	});
}

function readSail(id: string, placed: PlacedBody, options: ShellOptions) {
	const roof = readCutFace(placed, 'top');
	const anchorCount = /* Exact arithmetic: a four-corner sail. */ 4;
	if (!roof || roof.inset.length < anchorCount)
		throw new RangeError('Sail needs four roof anchors');
	const corners = Array.from(
		{ length: anchorCount },
		(_, index) => roof.inset[Math.floor((index * roof.inset.length) / anchorCount)]
	);
	const [first, second, third, fourth] = corners.map((position, index) => ({
		id: `corner-${index + 1}`,
		position
	}));
	return createTensileSail({
		id,
		corners: [first, second, third, fourth],
		sagRatio: options.sagRatio
	});
}

function readShellMaterial(
	id: string,
	placed: PlacedBody,
	options: ShellOptions,
	thicknessM: number
) {
	if (options.type === 'band')
		return readSurveyedShell(readBandShell(id, placed, options, thicknessM), thicknessM);
	if (options.type === 'tensile-sail')
		return readSurveyedShell(readSail(id, placed, options), thicknessM);
	const { offsetM, facets, rimM } = bodyShellRanges;
	const shell = buildShell(
		{
			body: placed.id,
			core: [placed.id],
			frame: worldBodyFrame.frame,
			offsetM: offsetM.default,
			facets: facets.default,
			rimM: rimM.default,
			thicknessM
		},
		[readBodyPoints(placed)],
		worldBodyFrame,
		readBodyBounds(placed).min[2]
	);
	return readPlateShell(shell, options.type === 'perforated');
}

const defaultShellThickness: Readonly<Record<ShellOptions['type'], number>> = {
	plate: bodyShellThicknessM,
	perforated: bodyShellThicknessM,
	band: bandShellDepthM,
	'tensile-sail': bodyDefaults.bodySailThicknessM
};

export function applyShell(
	placed: PlacedBody,
	options: ShellOptions,
	key: string
): FittedShell | SkipReason {
	const id = `${key}/${placed.id}`;
	const thicknessM = options.thicknessM ?? defaultShellThickness[options.type];
	try {
		const { faces, pieces } = readShellMaterial(id, placed, options, thicknessM);
		return {
			geometry: { id, body: placed.id, type: options.type, slot: 'shell', thicknessM, faces },
			material: pieces
		};
	} catch (error) {
		if (error instanceof RangeError) return 'no-fit';
		throw error;
	}
}
