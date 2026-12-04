import { interpolation, type Vec3 } from '../../core/geometry';
import { required } from '../../core/invariant';
import { accessDeckThicknessM, type MovementNode } from '../../domain/movement-network';
import type { CitySite } from '../city-site';
import { defaults } from '../../../config/city-movement';
import { link, type Link } from './links';

// Exact arithmetic: distance along the bridge starts at zero chainage.
export function bridgeLink(
	id: string,
	from: MovementNode,
	to: MovementNode,
	via: readonly Vec3[],
	site?: CitySite
) {
	const ring = [from.position, ...via, to.position];
	const chainage = /* Exact arithmetic: route starts with zero chainage. */ [0];
	for (let j = 1; j < ring.length; j++)
		chainage.push(
			chainage[j - 1] + Math.hypot(ring[j][0] - ring[j - 1][0], ring[j][1] - ring[j - 1][1])
		);
	const midpoints = via.map(([x, y], j): Vec3 => [
		x,
		y,
		from.position[2] +
			((to.position[2] - from.position[2]) * chainage[j + 1]) /
				required(chainage.at(-1), 'bridge length')
	]);
	if (!site) return link('bridge/' + id, 'bridge', from, to, midpoints);
	const deck = raiseBridge([from.position, ...midpoints, to.position], site);

	return link('bridge/' + id, 'bridge', from, to, deck.slice(1, -1), bridgeBearings(deck, site));
}

function deckSegments(deck: readonly Vec3[]) {
	let total = 0;
	return deck.slice(1).map((end, i) => {
		const start = deck[i];
		const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
		const from = total;
		total += length;
		return { start, end, length, from, to: total };
	});
}

function raiseBridge(deck: readonly Vec3[], site: CitySite) {
	const segments = deckSegments(deck);
	const length = required(segments.at(-1), 'bridge deck length').to;
	const { bridgeRampLengthM, bridgeFreeboardM, groundTraceStepM } = defaults;
	const ramp = Math.min(bridgeRampLengthM, length / 2);
	const probes = segments.flatMap(({ start, end, length: run, from, to }) => {
		const count = Math.ceil(run / groundTraceStepM);
		const chainages = Array.from({ length: count }, (_, i) =>
			i + 1 === count ? to : from + (run * (i + 1)) / count
		);
		for (const breakM of [ramp, length - ramp]) {
			if (breakM > from && breakM < to && !chainages.includes(breakM)) chainages.push(breakM);
		}
		return chainages
			.sort((a, b) => a - b)
			.map((chainage) => {
				const point = interpolation(start, end, (chainage - from) / run);
				const share = Math.min(1, chainage / ramp, (length - chainage) / ramp);
				return { point, share, water: site.sampleGround(point[0], point[1]).waterHeight };
			});
	});
	const rise = Math.max(
		0,
		...probes.map(({ point, water, share }) =>
			water === undefined || share <= 0
				? 0
				: (water + accessDeckThicknessM + bridgeFreeboardM - point[2]) / share
		)
	);
	return [
		deck[0],
		...probes.slice(0, -1).map(({ point: [x, y, z], share }): Vec3 => [x, y, z + rise * share]),
		required(deck.at(-1), 'bridge deck end')
	];
}

function bridgeBearings(deck: readonly Vec3[], site: CitySite): NonNullable<Link['supports']> {
	const segments = deckSegments(deck);
	const length = required(segments.at(-1), 'bridge deck length').to;
	const count = Math.ceil(length / defaults.bridgePierIntervalM);
	const supports: NonNullable<Link['supports']>[number][] = [];
	for (let i = 0; i < count; i++) {
		const chainage = (length * (i + 0.5)) / count;
		const {
			start,
			end,
			from,
			length: run
		} = required(
			segments.find(({ to }) => to >= chainage),
			'bridge bearing span'
		);
		const top = interpolation(start, end, (chainage - from) / run);
		const [x, y, z] = top;
		const { height } = site.sampleGround(x, y);
		if (height < z - accessDeckThicknessM) supports.push({ base: [x, y, height], top });
	}
	return supports;
}
