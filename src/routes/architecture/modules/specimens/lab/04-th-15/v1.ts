import type { LabVariant } from './index';
import { addGable, MeshBuilder, readProfile, th15Camera, type Gable } from './geo-a';

const t = 0.55;
const door = { a0: 3.8, a1: 5.4, b0: 0, b1: 2.4 };
const courtyard = { y0: 6.0, y1: 14.7 };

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

const b: Gable = {
	xL: 0,
	xR: 6.6,
	xRidge: 3.3,
	eaveL: 3.0,
	eaveR: 3.0,
	ridge: 5.4,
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
	leftRoofCuts: [{ a0: courtyard.y0, a1: courtyard.y1, b0: 0.14, b1: 1 }],
	rightRoofCuts: [{ a0: courtyard.y0, a1: courtyard.y1, b0: 0.42, b1: 1 }]
};

/** Faithful parallel shells: two mitered hollow gables sharing the wall at x = 0. */
export const variant: LabVariant = {
	id: '04-th-15-v1',
	title: 'Clean parallel mitered shells',
	camera: th15Camera,
	build() {
		const grain = { amount: 0.015, cellM: 0.18 };
		const ma = new MeshBuilder();
		addGable(ma, a);
		const mb = new MeshBuilder();
		addGable(mb, b);
		// Thin ridge beam framing the courtyard across the open ridge.
		const { iApex } = readProfile(b);
		mb.box([b.xRidge - 0.15, courtyard.y0, iApex[1]], [b.xRidge + 0.15, courtyard.y1, b.ridge - 0.05]);
		const box = [ma.bounds(), mb.bounds()];
		return {
			drawables: [
				ma.drawable('th15-v1-a', '--neutral-150', { grain }),
				mb.drawable('th15-v1-b', '--neutral-150', { grain })
			],
			focus: {
				min: [Math.min(box[0].min[0], box[1].min[0]), Math.min(box[0].min[1], box[1].min[1]), 0],
				max: [
					Math.max(box[0].max[0], box[1].max[0]),
					Math.max(box[0].max[1], box[1].max[1]),
					Math.max(box[0].max[2], box[1].max[2])
				]
			}
		};
	}
};
