import { distance, measurePolygon, type Vec2 } from '../../core/geometry';
import { Random } from '../../core/random';
import {
	area2,
	boundingBox,
	canonical,
	compareId,
	convex,
	cross,
	delta,
	differenceArea,
	dot,
	edges,
	frameFor,
	intersectionArea,
	key,
	left,
	norm2,
	onSide,
	range,
	simpleRing,
	split,
	type Point,
	type Ring
} from './subdivision-frame';
import {
	incidence,
	stitch,
	validateLot,
	type Frame,
	type Label,
	type Region,
	type Ridge
} from './subdivision-oracle';
import {
	readSkeleton,
	repairNeighbors,
	sliceSkeleton,
	stitchSkeleton
} from './skeleton-subdivision';
import type { SubdivisionGate, SubdivisionInput, SubdivisionResult } from './subdivision-types';

function variation(values: readonly number[]) {
	if (values.length < 2) return 0;
	const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
	return (
		Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)) /
		mean
	);
}

function unique(points: readonly Point[]) {
	return [...new Map(points.map((p) => [key(p), p])).values()];
}

function lengthOf(ring: readonly Vec2[]) {
	return ring.reduce((sum, a, i) => sum + distance(a, ring[(i + 1) % ring.length]), 0);
}

function validPolicy({ tier, policy, seed, blockId }: SubdivisionInput) {
	return (
		blockId.length > 0 &&
		Number.isSafeInteger(seed) &&
		[tier.widthM, tier.depthM, tier.areaM2].every(
			([low, high]) => Number.isFinite(high) && low > 0 && low <= high
		) &&
		tier.aspectMax >= 1 &&
		tier.aspectMax <= (tier.aspectClass === 'medieval' ? 6 : 4) &&
		Number.isFinite(tier.setbackM) &&
		tier.setbackM >= 0 &&
		tier.depthM[0] > 2 * tier.setbackM &&
		tier.doorWidthM > 0 &&
		tier.widthM[1] >= tier.doorWidthM + 2 * tier.setbackM &&
		Object.values(policy).every((value) => Number.isFinite(value) && value > 0) &&
		policy.maxBlockExtentM / policy.quantumM <= Number.MAX_SAFE_INTEGER &&
		Number.isSafeInteger(policy.maxCandidates) &&
		Number.isSafeInteger(policy.fitStations)
	);
}

function partitions(
	ring: Ring,
	labels: readonly Label[],
	widthM: readonly [number, number],
	frame: Frame
) {
	const box = boundingBox(ring);
	const axes = box.width >= box.depth ? [box.axis, box.normal] : [box.normal, box.axis];
	const candidates = axes.map((axis) => {
		const [lo, hi] = range(ring, axis);
		return { axis, station: lo + hi, divisor: 2n };
	});
	const dimensioned: typeof candidates = [];
	for (const { a, b, source } of labels) {
		if (source.kind !== 'lane') continue;
		const axis = delta(b, a);
		const [lo, hi] = range(ring, axis);
		const from = dot(a, axis);
		const to = dot(b, axis);
		const start = lo > from ? lo : from;
		const end = hi < to ? hi : to;
		if (end <= start) continue;
		for (const [station, divisor] of [
			[lo + hi, 2n],
			[start + end, 2n],
			[from + to, 2n],
			[2n * start + end, 3n],
			[start + 2n * end, 3n]
		])
			candidates.push({ axis, station, divisor });
		const quantum = frame.length([1n, 0n]);
		for (const width of widthM) {
			const span = BigInt(Math.round((width * frame.length(axis)) / quantum ** 2));
			if (start + span >= end) continue;
			dimensioned.push(
				{ axis, station: start + span, divisor: 1n },
				{ axis, station: end - span, divisor: 1n }
			);
		}
	}
	return [...candidates, ...dimensioned];
}

function frontageBands(
	ring: Ring,
	labels: readonly Label[],
	depth: number,
	frame: Frame,
	quantum: number
) {
	for (const { a, b, source } of labels) {
		if (source.kind !== 'lane') continue;
		const inward = left(delta(b, a));
		const offset = BigInt(Math.round((depth * frame.length(inward)) / quantum ** 2));
		const [lo, hi] = range(ring, inward);
		if (hi - lo <= 2n * offset) continue;
		const opposite = labels.find(
			({ a: u, b: v, source: side }) =>
				side.kind === 'lane' &&
				cross(delta(v, u), inward) !== 0n &&
				dot(delta(v, u), inward) === 0n &&
				dot(u, inward) === hi
		);
		if (!opposite) continue;
		const [front, back] = split(ring, inward, lo + offset);
		const [court, rear] = split(back, inward, hi - offset);
		if (
			!labels.some(
				({ a: u, b: v, source: side }) =>
					(side.kind === 'lane' || side.kind === 'passage') &&
					edges(court).some(([p, q]) => onSide(p, u, v, 2n) && onSide(q, u, v, 2n))
			)
		)
			continue;
		return { front, court, rear };
	}
}

function fieldRegions(
	ring: Ring,
	attempt: number,
	input: SubdivisionInput,
	frame: Frame
): Region[] {
	const { tier } = input;
	const area = frame.area(ring);
	const minCount = Math.ceil(area / tier.areaM2[1]);
	const maxCount = Math.floor(area / tier.areaM2[0]);
	const count = minCount + (attempt % (maxCount - minCount + 1));
	if (count <= 0 || count > input.policy.maxCandidates) return [];
	const random = Random.create({ seed: input.seed }).derive(
		JSON.stringify(['city-plan/3', input.blockId, 'voronoi', attempt])
	);
	const [loX, hiX] = range(ring, [1n, 0n]);
	const [loY, hiY] = range(ring, [0n, 1n]);
	const separation = Math.min(tier.widthM[0], tier.depthM[0]) / 2;
	const sites: Point[] = [];
	for (let draw = 0; draw < input.policy.maxCandidates && sites.length < count; draw++) {
		const point: Point = [
			loX + BigInt(Math.round(random.number() * Number(hiX - loX))),
			loY + BigInt(Math.round(random.number() * Number(hiY - loY)))
		];
		if (
			edges(ring).every(([a, b]) => cross(delta(b, a), delta(point, a)) > 0n) &&
			sites.every((site) => frame.length(delta(point, site)) >= separation)
		)
			sites.push(point);
	}
	if (sites.length !== count) return [];
	return sites.map((site, index) => {
		let cell = ring;
		for (const other of sites) {
			if (other === site || cell.length < 3) continue;
			cell = split(cell, delta(other, site), norm2(other) - norm2(site), 2n)[0];
		}
		return { ring: cell, path: ['site', index, key(site)] };
	});
}

/** Partitions one labelled net block. A rejection publishes no partial holdings. */
export function subdivideBlock(input: SubdivisionInput): SubdivisionResult {
	const { blockId, mode, boundary, policy, tier } = input;
	let attempted = 0;
	const candidates: string[] = [];
	let failed: SubdivisionGate = 'geometry';
	let measurements: Record<string, number> = {};
	const reject = (
		reason: Extract<SubdivisionResult, { status: 'rejected' }>['reason']
	): SubdivisionResult => ({
		status: 'rejected',
		blockId,
		mode,
		reason,
		constraint: failed,
		attempted,
		candidates,
		measures: measurements
	});
	if (!validPolicy(input) || !boundary[0] || boundary[0].length < 3) return reject('invalid-input');
	const gross = input.grossOutline ?? boundary[0];
	if (gross.length < 3 || gross.some((point) => point.some((value) => !Number.isFinite(value))))
		return reject('invalid-input');
	const frame = frameFor(gross, policy.quantumM, policy.maxBlockExtentM);
	let original: Ring;
	let labels: Label[];
	try {
		gross.forEach(frame.snap);
		boundary.forEach((ring) => ring.forEach(frame.snap));
		original = canonical(boundary[0].map(frame.snap));
		labels = input.intervals
			.map((source) => ({
				source,
				a: frame.snap(source.from),
				b: frame.snap(source.to)
			}))
			.sort((a, b) => compareId(a.source.id, b.source.id));
	} catch {
		failed = 'precision';
		return reject('invalid-input');
	}
	if (
		area2(original) <= 0n ||
		new Set(original.map(key)).size !== original.length ||
		!simpleRing(original)
	)
		return reject('invalid-input');
	if (boundary.length !== 1 || (mode !== 'skeleton' && mode !== 'single' && !convex(original)))
		return reject('unsupported-geometry');
	if (
		new Set(labels.map(({ source }) => source.id)).size !== labels.length ||
		labels.some(
			({ source, a, b }) =>
				key(a) === key(b) ||
				!edges(original).some(
					([u, v]) =>
						onSide(a, u, v, 2n) && onSide(b, u, v, 2n) && dot(delta(b, a), delta(v, u)) > 0n
				) ||
				(source.kind === 'lane' &&
					(source.centerline.some((p) => p.some((value) => !Number.isFinite(value))) ||
						source.chainageM.some((value) => !Number.isFinite(value)) ||
						source.chainageM[0] >= source.chainageM[1]))
		)
	)
		return reject('invalid-input');
	if (
		mode === 'voronoi' &&
		(!input.fieldAxis.every(Number.isFinite) || Math.hypot(...input.fieldAxis) < policy.quantumM)
	)
		return reject('invalid-input');
	original = stitch(original, unique(labels.flatMap(({ a, b }) => [a, b])));
	const netAreaM2 = measurePolygon(
		boundary[0].map(([x, y]) => [x - frame.origin[0], y - frame.origin[1]])
	).area;
	const displacement = policy.quantumM / Math.SQRT2;
	const snapBudgetM2 =
		lengthOf(boundary[0]) * displacement + boundary[0].length * displacement ** 2;
	measurements = { netAreaM2, snapBudgetM2 };
	if (
		snapBudgetM2 > policy.areaToleranceM2 ||
		Math.abs(netAreaM2 - frame.area(original)) > policy.areaToleranceM2
	) {
		failed = 'precision';
		return reject('invalid-input');
	}
	if (netAreaM2 < tier.areaM2[0] - policy.areaToleranceM2) {
		failed = 'dimensions';
		return reject('incompatible');
	}
	if (mode !== 'voronoi' && !labels.some(({ source }) => source.kind === 'lane')) {
		failed = 'access';
		return reject('incompatible');
	}
	const bands =
		mode === 'frontage-strip' && policy.courtDepthM
			? frontageBands(original, labels, policy.courtDepthM, frame, policy.quantumM)
			: undefined;
	const courtId = JSON.stringify(['city-plan/3', blockId, 'court']);
	const minimum = tier.areaM2[0] - policy.overlapToleranceM2;
	const roots = bands
		? [
				{ ring: bands.front, path: ['front'] },
				{ ring: bands.rear, path: ['rear'] }
			]
		: [{ ring: original, path: [] }];

	function certify(
		regions: readonly Region[],
		bisectors: readonly Ridge[] = []
	): SubdivisionResult | undefined {
		const vertices = unique([
			...original,
			...regions.flatMap(({ ring }) => ring),
			...(bands?.court ?? [])
		]);
		const rows = regions
			.map(({ ring, path }) => ({
				ring: stitch(ring, vertices),
				path,
				id: JSON.stringify(['city-plan/3', blockId, path])
			}))
			.sort((a, b) => compareId(a.id, b.id));
		const court = bands && { id: courtId, ring: stitch(bands.court, vertices) };
		const partition = [...rows, ...(court ? [court] : [])];
		const rings = partition.map(({ ring }) => ring);
		const contacts = incidence(partition, labels, frame);
		if (
			!contacts ||
			rings.some(
				(ring) =>
					!simpleRing(ring) ||
					edges(ring).some(([a, b]) => frame.length(delta(b, a)) < policy.minimumEdgeM)
			)
		) {
			failed = 'topology';
			return;
		}
		// Unpaired edges must be exterior. This catches unmatched T-junctions even below area tolerance.
		if (
			contacts.some((list, i) =>
				list.some(({ neighborId }, j) => {
					if (neighborId) return false;
					const a = rings[i][j];
					const b = rings[i][(j + 1) % rings[i].length];
					return !edges(original).some(([u, v]) => onSide(a, u, v, 2n) && onSide(b, u, v, 2n));
				})
			)
		) {
			failed = 'topology';
			return;
		}
		const lots = [];
		for (const [i, { id, path, ring }] of rows.entries()) {
			const measured = validateLot(ring, original, labels, frame, input, bisectors);
			if (typeof measured === 'string') {
				failed = measured;
				return;
			}
			lots.push({ ...measured, id, lineage: path, intervals: contacts[i] });
		}
		const areaVariation = variation(lots.map(({ areaM2 }) => areaM2));
		const widthVariation = variation(lots.map(({ widthM }) => widthM));
		const lotAreaM2 = lots.reduce((total, { areaM2 }) => total + areaM2, 0);
		const remainderAreaM2 = court ? frame.area(court.ring) : 0;
		const outsideM2 = differenceArea(rings, [original], policy.quantumM);
		const uncoveredM2 = differenceArea([original], rings, policy.quantumM);
		let overlapM2 = 0;
		for (const [i, ring] of rings.entries()) {
			for (const other of rings.slice(i + 1))
				overlapM2 = Math.max(overlapM2, intersectionArea(ring, other, policy.quantumM));
		}
		const publishedArea = rings.reduce(
			(sum, ring) =>
				sum +
				measurePolygon(
					ring.map(frame.read).map(([x, y]) => [x - frame.origin[0], y - frame.origin[1]])
				).area,
			0
		);
		const unsnappedErrorM2 = Math.abs(netAreaM2 - publishedArea);
		const partitionSnapBudgetM2 =
			snapBudgetM2 +
			rings.reduce(
				(sum, ring) =>
					sum + lengthOf(ring.map(frame.read)) * displacement + ring.length * displacement ** 2,
				0
			);
		if (partitionSnapBudgetM2 > policy.areaToleranceM2) {
			failed = 'precision';
			return;
		}
		const measures = {
			netAreaM2,
			lotAreaM2,
			remainderAreaM2,
			outsideM2,
			uncoveredM2,
			overlapM2,
			unsnappedErrorM2,
			snapBudgetM2: partitionSnapBudgetM2,
			areaVariation,
			widthVariation
		};
		measurements = measures;
		if (overlapM2 > policy.overlapToleranceM2) {
			failed = 'topology';
			return;
		}
		if (Math.max(unsnappedErrorM2, outsideM2, uncoveredM2) > policy.areaToleranceM2) {
			failed = 'conservation';
			return;
		}
		if (areaVariation > policy.areaVariationMax || widthVariation > policy.widthVariationMax) {
			failed = 'uniformity';
			return;
		}
		const remainder = court
			? [
					{
						id: courtId,
						kind: 'court' as const,
						outline: court.ring.map(frame.read),
						intervals: contacts[rows.length]
					}
				]
			: [];
		return { status: 'partition', blockId, lots, remainder, measures, attempted };
	}

	function search(
		pending: readonly Region[],
		complete: readonly Region[]
	): SubdivisionResult | undefined {
		const [first, ...rest] = pending;
		if (!first) return certify(complete);
		const ring = stitch(first.ring, original);
		const measured = validateLot(ring, original, labels, frame, input);
		if (typeof measured !== 'string') {
			const result = search(rest, [...complete, first]);
			if (result) return result;
		} else failed = measured;
		if (mode === 'single' || frame.area(ring) < 2 * minimum) return;
		const tried = new Set<string>();
		for (const { axis, station, divisor } of partitions(ring, labels, tier.widthM, frame)) {
			if (attempted >= policy.maxCandidates) break;
			attempted++;
			candidates.push(JSON.stringify([first.path, key(axis), String(station), String(divisor)]));
			const children = split(ring, axis, station, divisor);
			if (
				children.some((child) => child.length < 3 || frame.area(child) < minimum || !convex(child))
			)
				continue;
			const signature = children
				.map((child) => child.map(key).join('/'))
				.sort()
				.join('|');
			if (tried.has(signature)) continue;
			tried.add(signature);
			const result = search(
				[...children.map((ring, i) => ({ ring, path: [...first.path, i] })), ...rest],
				complete
			);
			if (result) return result;
		}
	}
	if (mode === 'skeleton') {
		const skeleton = readSkeleton(original, labels, frame);
		if (!skeleton) return reject('unsupported-geometry');
		const { faces, bisectors } = skeleton;
		const seen = new Set<string>();
		function repair(regions: readonly Region[], reslice: boolean): SubdivisionResult | undefined {
			if (attempted >= policy.maxCandidates) return;
			const stitched = stitchSkeleton(regions, original);
			const signature =
				String(reslice) +
				':' +
				stitched
					.map(({ ring }) => ring.map(key).join('/'))
					.sort()
					.join('|');
			if (seen.has(signature)) return;
			seen.add(signature);
			attempted++;
			candidates.push(JSON.stringify(stitched.map(({ path }) => path)));
			for (const [i, { ring, path }] of stitched.entries()) {
				const measured = validateLot(ring, original, labels, frame, input, bisectors);
				if (typeof measured !== 'string') continue;
				failed = measured;
				for (const peer of repairNeighbors(
					stitched,
					i,
					2 * tier.areaM2[1] + policy.overlapToleranceM2,
					frame
				)) {
					const lineage = [...path, ...stitched[peer.index].path];
					const others = stitched.filter((_, j) => j !== i && j !== peer.index);
					if (frame.area(peer.ring) <= tier.areaM2[1] + policy.overlapToleranceM2) {
						const result = repair([{ ring: peer.ring, path: lineage }, ...others], reslice);
						if (result) return result;
					}
					if (!reslice) continue;
					for (const { axis, station, divisor } of partitions(
						peer.ring,
						labels,
						tier.widthM,
						frame
					)) {
						if (attempted >= policy.maxCandidates) break;
						attempted++;
						candidates.push(JSON.stringify([lineage, key(axis), String(station), String(divisor)]));
						const pieces = split(peer.ring, axis, station, divisor);
						if (
							pieces.some(
								(piece) =>
									!simpleRing(piece) ||
									frame.area(piece) < minimum ||
									frame.area(piece) > tier.areaM2[1] + policy.overlapToleranceM2
							)
						)
							continue;
						const result = repair(
							[
								...pieces.map((part, j) => ({ ring: part, path: [...lineage, 'repair', j] })),
								...others
							],
							reslice
						);
						if (result) return result;
					}
				}
				return;
			}
			return certify(stitched, bisectors);
		}
		for (const reslice of [false, true]) {
			for (
				let offset = 0;
				offset < policy.fitStations && attempted < policy.maxCandidates;
				offset++
			) {
				const regions = sliceSkeleton(faces, tier, frame, offset);
				if (!regions) continue;
				const result = repair(regions, reslice);
				if (result) return result;
			}
		}
	} else if (mode === 'voronoi') {
		if (Math.ceil(netAreaM2 / tier.areaM2[1]) > Math.floor(netAreaM2 / tier.areaM2[0])) {
			failed = 'dimensions';
			return reject('incompatible');
		}
		for (; attempted < policy.maxCandidates; attempted++) {
			const fields = fieldRegions(original, attempted, input, frame);
			candidates.push(JSON.stringify([attempted, fields.map(({ path }) => path)]));
			if (!fields.length || fields.some(({ ring }) => ring.length < 3)) continue;
			const result = certify(fields);
			if (result) return result;
		}
	} else {
		const result = search(roots, []);
		if (result) return result;
	}
	return reject(mode === 'single' ? 'incompatible' : 'search-exhausted');
}
