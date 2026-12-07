import { readVertexMean, type Vec2 } from '../../core/geometry';
import type { CityColumn } from '../../domain/city-volume';
import type { RailCorridor } from '../../domain/transit-line';
import { cityWindow, type CityGrid, type CitySite } from '../city-site';
import { defaults } from '../../../config/city-movement';
import type { groundSurvey } from './ground';

export function localCorridors(
	site: CitySite,
	layout: CityGrid,
	columns: readonly CityColumn[],
	ground: ReturnType<typeof groundSurvey>
): RailCorridor[] {
	const { origin, bearing, length, width } = cityWindow(site, layout.grid);
	const window = Math.min(length, width);
	const halfLengths = [defaults.localRailWindowShare, defaults.localRailShortWindowShare].map(
		(share) => (window * share) / 2
	);
	const centers = columns.map(({ corners, levels }) => ({
		point: readVertexMean(corners.map(({ position }) => position)),
		levels
	}));
	const lines: { corridor: RailCorridor; balance: number }[] = [];
	function add([x, y]: Vec2, u: number, v: number) {
		const chainage = centers.map(({ point: [px, py], levels }) => ({
			along: (px - x) * u + (py - y) * v,
			side: (py - y) * u - (px - x) * v,
			levels
		}));
		for (const half of halfLengths) {
			let left = 0;
			let right = 0;
			for (const { along, side, levels } of chainage) {
				if (Math.abs(along) > half) continue;
				if (side < 0) left += levels;
				else right += levels;
			}
			lines.push({
				corridor: [
					[x - u * half, y - v * half],
					[x + u * half, y + v * half]
				],
				balance: Math.min(left, right)
			});
		}
	}

	for (const {
		nodeIds: [first, last]
	} of ground.edges) {
		const a = ground.nodes.get(first);
		const b = ground.nodes.get(last);
		if (!a || !b) continue;
		const [x, y] = a.position;
		const [u, v] = b.position;
		const run = Math.hypot(u - x, v - y);
		if (run > 0) add([(x + u) / 2, (y + v) / 2], (u - x) / run, (v - y) / run);
	}
	for (
		let offset = 0;
		offset <= window / /* Exact arithmetic: sample one quarter of the window to each side. */ 4;
		offset += defaults.localRailCorridorStepM
	) {
		for (let i = 0; i < defaults.localRailHeadingCount; i++) {
			const angle = bearing + (i * Math.PI) / defaults.localRailHeadingCount;
			const u = Math.cos(angle);
			const v = Math.sin(angle);
			for (const delta of offset === 0 ? [offset] : [offset, -offset]) {
				add([origin[0] - v * delta, origin[1] + u * delta], u, v);
			}
		}
	}
	return lines.sort((a, b) => b.balance - a.balance).map(({ corridor }) => corridor);
}
export function regionalCorridors(
	at: (along: number, across: number) => Vec2,
	across: number
): RailCorridor[] {
	const half = defaults.railHalfLengthM;
	const corridors: RailCorridor[] = [];
	for (let i = 0; i <= defaults.railCorridorCount; i++) {
		const offset = i * defaults.railCorridorStepM;
		corridors.push([at(-half, across + offset), at(half, across + offset)]);
		if (i) corridors.push([at(-half, across - offset), at(half, across - offset)]);
	}
	return corridors;
}
