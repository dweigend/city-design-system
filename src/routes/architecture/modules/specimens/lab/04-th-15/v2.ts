import type { LabVariant } from './index';
import { addGable, MeshBuilder, th15Camera, type Gable } from './geo-a';

const t = 0.65;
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
	rightRoofCuts: [{ a0: 3.0, a1: 6.6, b0: 0.38, b1: 0.85 }]
};

/** B slides 1 m into A: its left slope dives into A's right slope and forms a valley. */
const b: Gable = {
	xL: -1.0,
	xR: 5.8,
	xRidge: 2.4,
	eaveL: 3.0,
	eaveR: 3.0,
	ridge: 5.4,
	y0: 2.8,
	y1: 17.3,
	t,
	backClosed: true,
	floor: 0.3,
	leftWall: [14 - t, 17.3],
	rightOpenings: [
		{ a0: 4.6, a1: 6.8, b0: 0.7, b1: 2.5 },
		{ a0: 14.5, a1: 15.6, b0: 0.5, b1: 2.5 }
	],
	leftRoofCuts: [
		{ a0: 2.8, a1: 14, b0: 0, b1: 0.22 },
		{ a0: courtyard.y0, a1: courtyard.y1, b0: 0.22, b1: 1 }
	],
	rightRoofCuts: [{ a0: courtyard.y0, a1: courtyard.y1, b0: 0.45, b1: 1 }]
};

/** Stepped concrete deck in B's front bay. */
function addDeck(mesh: MeshBuilder) {
	const x0 = 0;
	const x1 = b.xR - t;
	mesh.box([x0, b.y0, 0], [x1, 6.6, 0.3]);
	mesh.box([x0, 3.7, 0.3], [x1, 6.6, 0.6]);
	mesh.box([x0, 4.6, 0.6], [x1, 6.6, 0.9]);
}

/** Deep overlap: the lower gable interlocks with the steep one, cooler concrete, crisp edges. */
export const variant: LabVariant = {
	id: '04-th-15-v2',
	title: 'Deep-overlap valley and stepped deck',
	camera: th15Camera,
	build() {
		const mesh = new MeshBuilder();
		addGable(mesh, a);
		addGable(mesh, b);
		addDeck(mesh);
		const { min, max } = mesh.bounds();
		return {
			drawables: [
				mesh.drawable('th15-v2-shell', '--model-grey', {
					creaseAngleRad: 0.6,
					grain: { amount: 0.012, cellM: 0.2 }
				})
			],
			focus: { min: [min[0], min[1], 0], max }
		};
	}
};
