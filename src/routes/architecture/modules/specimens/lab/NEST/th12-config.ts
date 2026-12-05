import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';

export type Token = `--${string}`;
export type Box = readonly [min: Vec3, max: Vec3];
/** A rectangle in a plane: u from–to, v from–to. */
export type Rect = readonly [u0: number, u1: number, v0: number, v1: number];
/** Every size of the th-12 core in meters (x along the front, y to the rear, z up). The core
 * stands on z = 0 with its main block centered on the origin; its front faces −y. */
export const th12 = {
	main: [
		[-3.5, -2.6, 0],
		[3.5, 3, 6.4]
	],
	frontSkin: { y: [-3, -2.6], insetM: 0.05 },
	door: [-1, -0.2, 0, 2.3],
	window: [-2.5, -1.9, 3.9, 4.5],
	annex: [
		[-5.2, -2.2, 0],
		[-3.5, 2.4, 3.2]
	],
	annexDoor: [-4.8, -4.1, 0, 2.2],
	bone: [
		[-4, -2.4, 3.2],
		[-3.5, 1.6, 6.4]
	],
	boneOpening: [-1.6, -0.6, 3.6, 5.6],
	post: { at: [-4.7, -3] as Vec2, radiusM: 0.07, topZ: 3.2 },
	upperYellow: [
		[-3.3, -2.2, 6.4],
		[1.2, 2.9, 7.6]
	],
	rearYellow: [
		[-4.6, 0.8, 6.4],
		[-2.8, 3.2, 7.4]
	],
	rearLavender: [
		[-0.8, 2.3, 6.4],
		[1, 3.5, 8.5]
	],
	deck: { rect: [-3.8, 1.7, -3.2, 3] as Rect, z: [7.6, 7.76] },
	skylights: [
		[-3, -1.9, 1.2, 2.3],
		[-1.5, -0.6, 1.5, 2.5],
		[-2.6, -1.5, -0.4, 0.6],
		[-1, 0.1, -1.3, -0.3]
	] as readonly Rect[],
	perforation: { pitchM: 0.2, dashM: 0.07, marginM: 0.12, liftM: 0.01 },
	lavender: [
		[1.2, -1.8, 6.4],
		[4.9, 2.6, 8]
	],
	cobaltAccent: [
		[3.9, 2.6, 6.6],
		[5.1, 3.4, 8.3]
	],
	sageFlank: [
		[3.5, -0.8, 1.8],
		[4.4, 3, 6.4]
	],
	wedge: { y: 0.4, depthM: 2.4, run: [3.5, 5] as Vec2, heightM: 1.8 },
	blueBox: [
		[0.1, -4, 4],
		[1.9, -3, 5.8]
	],
	sageBox: [
		[1.9, -3.8, 2.3],
		[3.4, -3, 3.8]
	],
	hollowWallM: 0.16,
	backPanelM: 0.06,
	chute: {
		x: [1.8, 3.1] as Vec2,
		top: [-3, 1.9] as Vec2,
		foot: [-6.6, 0] as Vec2,
		floorM: 0.12,
		sideM: 0.1,
		sideHeightM: 0.45
	},
	bollards: {
		lollipop: {
			at: [-2.9, -6] as Vec2,
			stickM: 0.05,
			stickTopZ: 0.55,
			ball: [0.16, 0.26, 0.16],
			ballZ: [0.55, 0.68, 0.98, 1.1]
		},
		tall: { at: [-2.3, -5.8] as Vec2, radiusM: 0.17, topZ: 1.2 },
		short: { at: [-2.35, -6.35] as Vec2, radiusM: 0.2, topZ: 0.4 }
	},
	roundSides: 16,
	/** Room around the core the default camera keeps for any shell. */
	focusPadM: 1.5
} as const;
