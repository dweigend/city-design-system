import type { Vec2, Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { thickPlate } from './acrylic';
import { th12, type Rect, type Token } from './th12-config';
import { block, hollowBox, round, subtractHoles } from './th12-shapes';

/** The front skin of the main block with its doorway and window cut through, and the dark
 * reveals behind both openings. */
function frontWall(): Drawable[] {
	const [[x0, , z0], [x1, , z1]] = th12.main;
	const [front, back] = th12.frontSkin.y;
	const skin = subtractHoles([x0, x1, z0, z1], [th12.door, th12.window]).map((rect, i) =>
		block(`front-${i}`, '--nest-salmon', [
			[rect[0], front, rect[2]],
			[rect[1], back, rect[3]]
		])
	);
	const reveal = (id: string, color: Token, [u0, u1, v0, v1]: Rect) =>
		block(id, color, [
			[u0, back - th12.frontSkin.insetM, v0],
			[u1, back, v1]
		]);
	return [
		...skin,
		reveal('door', '--nest-door', th12.door),
		reveal('window', '--nest-salmon-shade', th12.window)
	];
}

/** The perforated mustard deck: plate pieces around the skylights and a dense dot grid. */
function deck(): Drawable[] {
	const { rect, z } = th12.deck;
	const plates = subtractHoles(rect, th12.skylights).map((piece, i) =>
		block(`deck-${i}`, '--nest-mustard', [
			[piece[0], piece[2], z[0]],
			[piece[1], piece[3], z[1]]
		])
	);
	const { pitchM, dashM, marginM, liftM } = th12.perforation;
	const top = z[1] + liftM;
	const clear = (x: number, y: number) =>
		!th12.skylights.some(
			([u0, u1, v0, v1]) =>
				x > u0 - marginM && x < u1 + marginM && y > v0 - marginM && y < v1 + marginM
		);
	const dots: number[] = [];
	for (let x = rect[0] + marginM; x <= rect[1] - marginM; x += pitchM)
		for (let y = rect[2] + marginM; y <= rect[3] - marginM; y += pitchM)
			if (clear(x, y)) dots.push(x - dashM / 2, y, top, x + dashM / 2, y, top);
	const perforation: Drawable = {
		id: 'th12-deck-perforation',
		color: '--nest-mustard-hole',
		finish: 'line',
		shape: plates[0].shape,
		strokeSegments: dots,
		stroke: { color: '--nest-mustard-hole', width: 1.6, opacity: 0.8 }
	};
	return [...plates, perforation];
}

/** The open-top orange chute sliding from the front wall down to the ground. */
function chute(): Drawable[] {
	const { x, top, foot, floorM, sideM, sideHeightM } = th12.chute;
	const at = (px: number, [py, pz]: Vec2, lift = 0): Vec3 => [px, py, pz + lift];
	const floor = thickPlate([at(x[0], top), at(x[0], foot), at(x[1], foot), at(x[1], top)], floorM, {
		outward: [0, 0, 1]
	});
	const side = (px: number, inward: number) =>
		thickPlate(
			[at(px, top), at(px, foot), at(px, foot, sideHeightM), at(px, top, sideHeightM)],
			sideM,
			{
				outward: [-inward, 0, 0]
			}
		);
	return [
		{ id: 'th12-chute-floor', color: '--nest-orange', finish: 'matte', shape: floor.shape },
		{ id: 'th12-chute-left', color: '--nest-orange', finish: 'matte', shape: side(x[0], 1).shape },
		{ id: 'th12-chute-right', color: '--nest-orange', finish: 'matte', shape: side(x[1], -1).shape }
	];
}

/** The dark-green triangular wedge low on the far right. */
function wedge(): Drawable {
	const { y, depthM, run, heightM } = th12.wedge;
	const { shape } = thickPlate(
		[
			[run[0], y, 0],
			[run[1], y, 0],
			[run[0], y, heightM]
		],
		depthM,
		{ outward: [0, -1, 0] }
	);
	return { id: 'th12-wedge', color: '--nest-forest', finish: 'matte', shape };
}

function apronDetails(): Drawable[] {
	const { lollipop, tall, short } = th12.bollards;
	const ball = lollipop.ball.map((radius, i) =>
		round(
			`lollipop-ball-${i}`,
			'--nest-sage',
			lollipop.at,
			radius,
			lollipop.ballZ[i],
			lollipop.ballZ[i + 1]
		)
	);
	return [
		round('lollipop-stick', '--nest-beige', lollipop.at, lollipop.stickM, 0, lollipop.stickTopZ),
		...ball,
		round('bollard-tall', '--nest-sage', tall.at, tall.radiusM, 0, tall.topZ),
		round('bollard-short', '--nest-lavender', short.at, short.radiusM, 0, short.topZ)
	];
}

/** The detailed coloured core of th-12, the house the NEST shells wrap. */
export function buildTh12CoreDrawables(): Drawable[] {
	const [annexDoor, boneOpening] = [th12.annexDoor, th12.boneOpening];
	const annexFront = th12.annex[0][1];
	const boneSide = th12.bone[0][0];
	const { post } = th12;
	return [
		block('main', '--nest-salmon', th12.main),
		...frontWall(),
		block('annex', '--nest-terracotta', th12.annex),
		block('annex-door', '--nest-door', [
			[annexDoor[0], annexFront - th12.frontSkin.insetM, annexDoor[2]],
			[annexDoor[1], annexFront, annexDoor[3]]
		]),
		block('bone', '--nest-bone', th12.bone),
		block('bone-opening', '--nest-door', [
			[boneSide - th12.frontSkin.insetM, boneOpening[0], boneOpening[2]],
			[boneSide, boneOpening[1], boneOpening[3]]
		]),
		round('post', '--nest-beige', post.at, post.radiusM, 0, post.topZ),
		block('upper-yellow', '--nest-yellow', th12.upperYellow),
		block('rear-yellow', '--nest-yellow', th12.rearYellow),
		block('rear-lavender', '--nest-lavender', th12.rearLavender),
		...deck(),
		block('lavender', '--nest-lavender', th12.lavender),
		block('cobalt-accent', '--nest-pale-cobalt', th12.cobaltAccent),
		block('sage-flank', '--nest-sage', th12.sageFlank),
		wedge(),
		...hollowBox('blue-box', '--nest-cobalt', '--nest-cobalt-deep', th12.blueBox),
		...hollowBox('sage-box', '--nest-sage', '--nest-sage-deep', th12.sageBox),
		...chute(),
		...apronDetails()
	];
}
