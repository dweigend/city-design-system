import { boxFaces, solidBox, specimen, windowOn } from './box.evidence';

// World-space measurements of the th-26 copy. The host envelopes predate the cuts;
// the solid pieces record occupied material after cutting.
const plinth = [-5, 3.2, -3.5, 4.7, 0, 1.3] as const;
const pinkCube = [-5, 2.2, -2.5, 4.7, 1.3, 8.5] as const;
const navySlab = [1, 3.2, -3.5, 2, 1.3, 11.4] as const;
const mintBody = [2.4, 6.6, -2.2, 1.8, 0, 9] as const;
const yellowBox = [-3.6, -1.1, 0.6, 3, 7.45, 10.05] as const;

const faces = [
	...boxFaces('plinth', plinth),
	...boxFaces('pink-cube', pinkCube),
	...boxFaces('navy-slab', navySlab),
	...boxFaces('mint-body', mintBody),
	...boxFaces('yellow-box', yellowBox)
];

type Box = Parameters<typeof solidBox>[1];

// Divide the occupied box around each recess. The fixture's source is the measured cut
// dimensions, so changes to the checker never regenerate the expected measurements.
function without(box: Box, cut: Box): readonly Box[] {
	const [x0, x1, y0, y1, z0, z1] = box;
	const left = Math.max(x0, cut[0]);
	const right = Math.min(x1, cut[1]);
	const front = Math.max(y0, cut[2]);
	const back = Math.min(y1, cut[3]);
	const below = Math.max(z0, cut[4]);
	const above = Math.min(z1, cut[5]);
	if (left >= right || front >= back || below >= above) return [box];
	const pieces: Box[] = [
		[x0, left, y0, y1, z0, z1],
		[right, x1, y0, y1, z0, z1],
		[left, right, y0, front, z0, z1],
		[left, right, back, y1, z0, z1],
		[left, right, front, back, z0, below],
		[left, right, front, back, above, z1]
	];
	return pieces.filter(([a, b, c, d, e, f]) => a < b && c < d && e < f);
}

function occupied(body: string, envelope: Box, cuts: readonly Box[]) {
	const pieces = cuts.reduce<readonly Box[]>(
		(parts, cut) => parts.flatMap((part) => without(part, cut)),
		[envelope]
	);
	return pieces.map((piece) => solidBox(body, piece));
}

const pinkFoot: Box = [-5, 2.2, -2.5, 4.7, 0, 1.3];
const navyFoot: Box = [1, 3.2, -3.5, 2, 0, 1.3];
const solids = [
	solidBox('plinth', pinkFoot),
	solidBox('plinth', navyFoot),
	...occupied('pink-cube', pinkCube, [
		[-4.65, 1.85, -2.15, 4.35, 8.05, 9],
		navySlab,
		[-3.82, -0.88, 0.38, 3.22, 7.23, 10.05],
		[-2.8, 0.6, -2.6, -1.9, 2, 6.7]
	]),
	...occupied('navy-slab', navySlab, [
		[1.3, 2.9, -3.2, 1.7, 11, 12],
		[0.9, 1.5, -0.3, 0.8, 8.05, 10.3]
	]),
	...occupied('mint-body', mintBody, [
		pinkFoot,
		navyFoot,
		navySlab,
		[3.5, 6.3, -1.9, 1.5, 8.65, 10],
		[5, 6.2, -2.3, -1.7, 2.8, 5.5],
		[4.3, 6.1, -2.3, -0.9, 6.1, 8.1]
	]),
	...occupied('yellow-box', yellowBox, [
		[-3.36, -1.34, 0.84, 2.76, 9.75, 11.05],
		[-3.35, -1.35, 0.5, 0.9, 9.05, 9.45]
	])
];

const openings = [
	windowOn('studio-window', 'pink-cube', '-y', [-2.8, 0.6, -2.5, -1.9, 2, 6.7]),
	windowOn('navy-west-1', 'navy-slab', '-x', [1, 1, -3.28, -2.72, 2.82, 3.38], 'navy-west'),
	windowOn('navy-front-1', 'navy-slab', '-y', [1.82, 2.38, -3.5, -3.5, 2.82, 3.38], 'navy-front'),
	windowOn('navy-west-2', 'navy-slab', '-x', [1, 1, -3.28, -2.72, 5.32, 5.88], 'navy-west'),
	windowOn('navy-front-2', 'navy-slab', '-y', [1.82, 2.38, -3.5, -3.5, 5.32, 5.88], 'navy-front'),
	windowOn('navy-west-3', 'navy-slab', '-x', [1, 1, -3.28, -2.72, 7.82, 8.38], 'navy-west'),
	windowOn('navy-front-3', 'navy-slab', '-y', [1.82, 2.38, -3.5, -3.5, 7.82, 8.38], 'navy-front'),
	windowOn('navy-upper-slot', 'navy-slab', '-x', [1, 1.5, -0.3, 0.8, 8.05, 10.3]),
	windowOn('yellow-roof-box-slot', 'yellow-box', '-y', [-3.35, -1.35, 0.6, 0.9, 9.05, 9.45]),
	{
		...windowOn('arched-door', 'mint-body', '-y', [5, 6.2, -2.2, -1.7, 2.8, 5.5]),
		kind: 'door' as const
	},
	windowOn('mint-upper-loggia', 'mint-body', '-y', [4.3, 6.1, -2.2, -0.9, 6.1, 8.1])
];

const copy = specimen(faces, solids, openings, 'th-26-copy');

export const th26 = {
	...copy,
	geometry: { ...copy.geometry, datums: [{ body: 'mint-body', level: 1, elevationM: 2.8 }] },
	storeysM: { 0: 0, 1: 2.5 }
};
