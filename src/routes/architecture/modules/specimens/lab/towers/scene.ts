import { bounds } from '$lib/core/geometry';
import { projectBodyGeometry } from '$lib/scene/architecture-projection';
import type { Drawable } from '$lib/scene/surface';
import type { LabScene } from '../../../lab/kit';
import { towerConfig } from './config';
import { generateTower, towerParamChanges, type TowerParams } from './generate';

/** Three calm model materials (COLOR-3): tower and podium, inserted boxes, bridges and pockets. */
const palette: Readonly<Record<string, `--${string}`>> = {
	'--model-pink': '--model-white',
	'--model-yellow': '--model-cork',
	'--model-orange': '--model-grey',
	'--model-cork': '--model-grey',
	'--cobalt-900': '--model-grey'
};
const stroke = { color: '--model-ink', width: 1, opacity: 0.3, hidden: 0 } as const;

const variants: Readonly<Record<string, TowerParams>> = Object.fromEntries(
	towerParamChanges.map(({ label, params }) => [label.split(' ')[0].replace('+', ''), params])
);
const named: Readonly<Record<string, TowerParams>> = {
	...variants,
	twist0: { twistMaxDeg: 0 },
	twistmax: { twistMaxDeg: 90 },
	twin: { twin: true },
	steep: { setbackTiers: [1, 0.72, 0.42] }
};

/** `?lab=tower-<seed>` or `?lab=tower-<seed>-<twist0|twistmax|twin|steep>` (#233). */
export function readTowerLab(id: string): LabScene | undefined {
	const match = /^tower-(\d+)(?:-([a-z0-9]+))?$/.exec(id);
	if (!match) return undefined;
	const seed = Number(match[1]);
	const params = match[2] ? named[match[2]] : {};
	if (!params) return undefined;
	const tower = generateTower(seed, params);
	const drawables: Drawable[] = projectBodyGeometry(tower.geometry, tower.bearing.foundations).map(
		(drawable) => ({
			...drawable,
			color: palette[drawable.color] ?? drawable.color,
			stroke,
			...(drawable.shape.kind === 'mesh' && { creaseAngleRad: 0.6 })
		})
	);
	const storeys = tower.towers.map(({ storeys }) => storeys).join(' + ');
	return {
		id,
		title: `Tower seed ${seed}${match[2] ? ` · ${match[2]}` : ''} · ${storeys} storeys`,
		drawables,
		camera: towerConfig.camera,
		focus: bounds(tower.geometry.faces.flatMap(({ outerM }) => outerM))
	};
}
