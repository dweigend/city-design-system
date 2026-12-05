import type { Vec2 } from '$lib/core/geometry';
import { Builder, look, type LabCamera, type LabScene } from '../../../lab/kit';
import { boundsOf, carveVolume, emitWeldedSolid, insertVolume, type Box3, type InsertMode, type Solid } from './mech3-insert';

/** PEN mechanism 3 generality check on th-25: a cork box pushed through a hollow blue shell.
 * Only the exported operations of `mech3-insert` are used; no th-26 special cases.
 * Camera axes: the portal face is -X (screen left), the cantilever face is -Y (screen right),
 * the cork box runs along +X and leaves the shell through its +X wall. */

const CAMERA: LabCamera = { bearing: -0.85, elevation: 0.36, fill: 0.86, zoom: 1.0 };

const L = {
	shell: look('glass', { grain: { amount: 0.02, cellM: 0.08 } }),
	lining: look('paper'),
	cork: look('osb', { grain: { amount: 0.14, cellM: 0.09 } }),
	steel: look('dark', { grain: { amount: 0.06, cellM: 0.2 } }),
	mullion: look('steel', { edge: false }),
	pane: look('dark', { finish: 'gloss', edge: false })
} as const;

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box3 => [x0, x1, y0, y1, z0, z1];

/** Shell: 6.8 m cube, 0.8 m walls, 0.3 m floor, 0.4 m roof. */
const S = { half: 3.4, inner: 2.6, floor: 0.3, ceiling: 6.0, top: 6.4, portalTop: 4.4, portalY: 0.8 } as const;

/** Cork box before insertion: 7.0 × 2.8 × 2.8 m, its front 0.3 m proud of the -Y face. */
const CORK = { length: 7.0, y0: -3.7, y1: -0.9, z0: 2.4, z1: 5.2, depthM: 4.6 } as const;

type Level = 1 | 2;

function th25(level: Level): LabScene {
	const b = new Builder();
	const v2 = level === 2;
	const { half, inner } = S;

	let shell: Solid = {
		id: 'blue-shell',
		look: L.shell,
		boxes: [box(-half, half, -half, half, 0, S.top)]
	};
	shell = carveVolume(
		shell,
		box(-inner, inner, -inner, inner, S.floor, S.ceiling), // hollow room
		box(-half - 0.1, -inner, -half - 0.1, S.portalY, v2 ? 0 : S.floor, S.portalTop), // -X portal, open to the corner
		box(-half - 0.1, -0.4, -half - 0.1, -inner, S.floor, S.portalTop) // -Y gap for the half-wall
	);

	// Penetration 1: the cork box enters through +X and cantilevers out of it.
	// v1 uses `pierce` as briefed; v2 uses `sink`, which keeps the -X lintel whole (see report).
	const corkRaw: Solid = {
		id: 'cork-box',
		look: L.cork,
		boxes: [box(0, CORK.length, CORK.y0, CORK.y1, CORK.z0, CORK.z1)]
	};
	const mode: InsertMode = v2 ? 'sink' : 'pierce';
	const pushed = insertVolume(shell, corkRaw, { face: '+x', depthM: CORK.depthM, mode, clearanceM: 0.04 });
	shell = pushed.host;
	let cork = pushed.guest;
	const cb = boundsOf(cork.boxes);

	// Open top over the cork box; the back strip of the +X wall stays as the beam's bearing.
	const skylight = [box(-1.4, inner, -half - 0.1, inner, cb[5] + 0.04, S.top + 0.1), box(inner, half + 0.1, -half - 0.1, 1.0, cb[5] + 0.04, S.top + 0.1)];
	shell = carveVolume(shell, ...skylight);

	// Penetration 2: the steel top beam sinks into a notch in roof and back wall.
	const beamRaw: Solid = { id: 'top-beam', look: L.steel, boxes: [box(-2.2, half, 1.62, 1.98, 0, 0.3)] };
	const notched = insertVolume(shell, beamRaw, { face: '+z', depthM: 0.3, mode: 'sink' });
	shell = notched.host;
	const beam = notched.guest;

	let lining: Solid | undefined;
	if (v2) {
		cork = ribbon(b, cork);
		lining = carveVolume(
			{
				id: 'lining',
				look: L.lining,
				boxes: [
					box(-inner, inner, -inner, inner, S.floor, S.floor + 0.04),
					box(-inner, inner, inner - 0.05, inner, S.floor, S.ceiling),
					box(inner - 0.05, inner, -inner, inner, S.floor, S.ceiling)
				]
			},
			pushed.seamBox,
			...skylight
		);
	}

	for (const s of [shell, cork, beam, ...(lining ? [lining] : [])]) emitWeldedSolid(b, s);

	// Diagonal suspension tie-rod from the beam onto the cork roof.
	b.rod([2.7, 1.8, 6.1], [1.3, -1.9, cb[5]], 0.07, L.steel, 10);

	if (v2) sculpt(b);

	const titles = {
		1: 'th-25 · PEN M3 gen v1 — pierce blockout',
		2: 'th-25 · PEN M3 gen v2 — sink, ribbon, chamfers, steel'
	};
	return { id: `pen-gen-th25-v${level}`, title: titles[level], drawables: b.parts, camera: CAMERA, focus: b.bounds(1.2) };
}

/** Wrap-around ribbon window on the -Y face and the +X end, carved from the placed cork box. */
function ribbon(b: Builder, cork: Solid): Solid {
	const [, x1, y0, y1] = boundsOf(cork.boxes);
	const [z0, z1, inset, start] = [3.1, 3.95, 0.25, 1.2];
	const carved = carveVolume(
		cork,
		box(start, x1 + 0.1, y0 - 0.1, y0 + inset, z0, z1),
		box(x1 - inset, x1 + 0.1, y0 - 0.1, y1 - 0.3, z0, z1)
	);
	b.box(start, x1 - inset, y0 + inset - 0.04, y0 + inset, z0, z1, L.pane);
	b.box(x1 - inset - 0.04, x1 - inset, y0 + inset, y1 - 0.3, z0, z1, L.pane);
	const front = y0 + 0.08;
	const end = x1 - 0.08;
	for (let x = start + 0.3; x < x1 - 0.1; x += 0.46) b.rod([x, front, z0], [x, front, z1], 0.025, L.mullion, 6);
	for (let y = front + 0.4; y < y1 - 0.35; y += 0.46) b.rod([end, y, z0], [end, y, z1], 0.025, L.mullion, 6);
	b.box(start, end, front - 0.02, front + 0.02, z0, z0 + 0.04, L.mullion);
	return carved;
}

/** Chamfered portal jamb, stepped half-wall, steel sill and stepped entrance plate. */
function sculpt(b: Builder) {
	const { half, inner, portalTop, portalY } = S;
	// Portal jamb: narrower at the floor, with a dark steel lining on the slanted face.
	const jamb: Vec2[] = [[0.2, 0], [portalY, 0], [portalY, portalTop]];
	b.extrude(jamb, [-half, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0], half - inner, L.shell);
	const lining: Vec2[] = [[0.14, 0], [0.2, 0], [portalY, portalTop], [portalY - 0.06, portalTop]];
	b.extrude(lining, [-half, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 0], half - inner, L.steel);
	// Half-wall: a thinner blue plate whose top rises toward the cork box.
	const wing: Vec2[] = [[-2.2, S.floor], [-0.4, S.floor], [-0.4, CORK.z0 - 0.04], [-2.2, 1.5]];
	b.extrude(wing, [0, -half + 0.45, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], 0.45, L.shell);
	// Steel sill across the portal and the stepped plate in front of it.
	b.box(-half, -inner, -half, portalY, 0, S.floor, L.steel);
	b.box(-5.6, -half, -3.3, 1.6, 0, 0.14, L.steel);
	b.box(-5.2, -half, -2.9, 1.2, 0.14, 0.3, L.steel);
	for (const y of [-3.3, 1.2]) b.box(-5.85, -5.45, y, y + 0.4, 0, 0.24, L.steel);
}

export const penScenes: Readonly<Record<string, () => LabScene>> = {
	'pen-gen-th25-v1': () => th25(1),
	'pen-gen-th25-v2': () => th25(2)
};
