import type { LabVariant } from './index';
import { addFigure, addGable, MeshBuilder, th15Camera, type Gable } from './geo-a';

const t = 0.55;
const door = { a0: 3.8, a1: 5.4, b0: 0, b1: 2.4 };
const courtyard = { y0: 5.6, y1: 15.2 };

const a: Gable = {
	xL: -5.2,
	xR: 0,
	xRidge: -2.6,
	eaveL: 3.4,
	eaveR: 3.4,
	ridge: 7.8,
	y0: 0,
	y1: 14,
	t,
	backClosed: true,
	floor: 0.3,
	rightOpenings: [door],
	rightRoofCuts: [{ a0: 3.0, a1: 6.6, b0: 0.35, b1: 0.85 }]
};

/** Off-centre ridge near A: a short steep left slope and a long sweeping right plane. */
const b: Gable = {
	xL: 0,
	xR: 6.6,
	xRidge: 1.8,
	eaveL: 3.2,
	eaveR: 2.8,
	ridge: 5.6,
	y0: 2.8,
	y1: 17.3,
	t,
	backClosed: true,
	floor: 0.3,
	leftOpenings: [door],
	rightOpenings: [
		{ a0: 4.6, a1: 6.8, b0: 0.7, b1: 2.5 },
		{ a0: 14.5, a1: 15.6, b0: 0.5, b1: 2.5 }
	],
	leftRoofCuts: [{ a0: courtyard.y0, a1: courtyard.y1, b0: 0.2, b1: 1 }],
	rightRoofCuts: [{ a0: courtyard.y0, a1: courtyard.y1, b0: 0.3, b1: 1 }]
};

/** One folded ribbon: shells plus a low apron that runs out under B's open front. */
export const variant: LabVariant = {
	id: '04-th-15-v3',
	title: 'Asymmetric ridge ribbon with scale figure',
	camera: th15Camera,
	build() {
		const grain = { amount: 0.015, cellM: 0.18 };
		const shell = new MeshBuilder();
		addGable(shell, a);
		addGable(shell, b);
		shell.box([0, 1.4, 0], [b.xR, b.y0, 0.18]);
		const person = new MeshBuilder();
		addFigure(person, [1.0, -1.6]);
		const s = shell.bounds();
		return {
			drawables: [
				shell.drawable('th15-v3-shell', '--neutral-150', { grain }),
				person.drawable('th15-v3-figure', '--neutral-500')
			],
			focus: { min: [s.min[0], Math.min(s.min[1], -1.8), 0], max: s.max }
		};
	}
};
