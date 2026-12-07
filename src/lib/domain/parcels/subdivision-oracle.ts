import { measurePointSegmentDistance, type Vec2 } from '../../core/geometry';
import {
	boundingBox,
	compareId,
	convex,
	cross,
	delta,
	differenceArea,
	dot,
	edges,
	frameFor,
	hull,
	key,
	left,
	norm2,
	onSide,
	range,
	type Point,
	type Ring
} from './subdivision-frame';
import type {
	BoundaryInterval,
	ParcelInterval,
	PlannedLot,
	SubdivisionGate,
	SubdivisionInput
} from './subdivision-types';

export type Frame = ReturnType<typeof frameFor>;
export type Label = Readonly<{ source: BoundaryInterval; a: Point; b: Point }>;
export type Region = Readonly<{ ring: Ring; path: readonly (number | string)[] }>;
export type Ridge = readonly [Point, Point];

export function edgeLabel(a: Point, b: Point, labels: readonly Label[], tolerance: bigint) {
	return labels.find(
		(label) => onSide(a, label.a, label.b, tolerance) && onSide(b, label.a, label.b, tolerance)
	);
}

function fraction(p: Point, a: Point, b: Point) {
	const axis = delta(b, a);
	return Number(dot(delta(p, a), axis)) / Number(norm2(axis));
}

function interpolate(a: Vec2, b: Vec2, t: number): Vec2 {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

type Contact = Readonly<{ a: Point; b: Point; label: Label; length: number }>;

function groupFronts(ring: Ring, labels: readonly Label[], frame: Frame, tolerance: bigint) {
	const groups: Contact[][] = [];
	let current: Contact[] | undefined;
	const sameLane = (a: Contact, b: Contact) => {
		const x = a.label.source;
		const y = b.label.source;
		if (x.kind !== 'lane' || y.kind !== 'lane') return false;
		if (x.logicalLaneId !== y.logicalLaneId || x.side !== y.side || key(a.b) !== key(b.a))
			return false;
		return x.id === y.id || x.chainageM[1] === y.chainageM[0];
	};
	for (const [a, b] of edges(ring)) {
		const label = edgeLabel(a, b, labels, tolerance);
		if (!label || label.source.kind !== 'lane') {
			current = undefined;
			continue;
		}
		const contact = { a, b, label, length: frame.length(delta(b, a)) };
		if (!current || !sameLane(current[current.length - 1], contact)) {
			current = [];
			groups.push(current);
		}
		current.push(contact);
	}
	const first = groups[0];
	const last = groups.at(-1);
	if (last && last !== first && sameLane(last[last.length - 1], first[0])) {
		first.unshift(...last);
		groups.pop();
	}
	return groups
		.map((contacts) => ({
			contacts,
			width: contacts.reduce((sum, contact) => sum + contact.length, 0)
		}))
		.sort(
			(a, b) =>
				b.width - a.width || compareId(a.contacts[0].label.source.id, b.contacts[0].label.source.id)
		);
}

function fittingRectangle(ring: Ring, contact: Contact, frame: Frame, input: SubdivisionInput) {
	const { tier, policy } = input;
	const a = frame.read(contact.a);
	const b = frame.read(contact.b);
	const direction = [(b[0] - a[0]) / contact.length, (b[1] - a[1]) / contact.length] as const;
	const at = (u: number, v: number): Vec2 => [
		a[0] + u * direction[0] - v * direction[1],
		a[1] + u * direction[1] + v * direction[0]
	];
	const world = ring.map(frame.read);
	const isConvex = convex(ring);
	const areaBound = policy.quantumM * Math.max(contact.length, tier.depthM[1]);
	// Convexity reduces rectangle and approach containment to their endpoints.
	function contained(point: Vec2, setback: number) {
		return world.every(([x, y], i) => {
			const [nx, ny] = world[(i + 1) % world.length];
			const sideX = nx - x;
			const sideY = ny - y;
			return (
				sideX * (point[1] - y) - sideY * (point[0] - x) >=
				setback * Math.hypot(sideX, sideY) - areaBound
			);
		});
	}
	const near = tier.setbackM;
	const interval = contact.length - 2 * near;
	if (interval < tier.doorWidthM) return;
	function fits(outline: readonly Vec2[], setback: number) {
		if (isConvex) return outline.every((point) => contained(point, setback));
		if (
			differenceArea([outline.map(frame.snap)], [ring], policy.quantumM) > policy.overlapToleranceM2
		)
			return false;
		if (setback === 0) return true;
		const tooNear = (vertices: readonly Vec2[], boundary: readonly Vec2[]) =>
			vertices.some((point) =>
				boundary.some(
					(a, i) =>
						measurePointSegmentDistance(point, a, boundary[(i + 1) % boundary.length]) <
						setback - policy.quantumM
				)
			);
		return !tooNear(outline, world) && !tooNear(world, outline);
	}
	const rectangleAt = (start: number, end: number, low: number, high: number) => [
		at(start, low),
		at(end, low),
		at(end, high),
		at(start, high)
	];
	let best: { witness: readonly Vec2[]; area: number; along: number } | undefined;
	for (let i = 0; i <= policy.fitStations; i++) {
		const start = near + (i * interval) / policy.fitStations;
		for (let j = i + 1; j <= policy.fitStations; j++) {
			const end = near + (j * interval) / policy.fitStations;
			const width = end - start;
			if (width < tier.doorWidthM) continue;
			const depthMin = tier.depthM[0] - 2 * near;
			let far = near + depthMin;
			if (!fits(rectangleAt(start, end, near, far), near)) continue;
			let upper = tier.depthM[1];
			for (let step = 0; step < policy.fitStations; step++) {
				const mid = (far + upper) / 2;
				if (fits(rectangleAt(start, end, near, mid), near)) far = mid;
				else upper = mid;
			}
			const along = (start + end) / 2;
			const area = width * (far - near);
			if (best && area <= best.area) continue;
			const witness = rectangleAt(start, end, near, far);
			const halfDoor = tier.doorWidthM / 2;
			if (near > 0 && !fits(rectangleAt(along - halfDoor, along + halfDoor, 0, near), 0)) continue;
			if (
				differenceArea([witness.map(frame.snap)], [ring], policy.quantumM) >
				policy.overlapToleranceM2
			)
				continue;
			best = { witness, area, along };
		}
	}
	if (!best) return;
	return { ...best, portal: at(best.along, 0), door: at(best.along, near) };
}

function readAngles(ring: Ring, original: Ring) {
	const inheritedAnglesDeg: number[] = [];
	for (const [i, corner] of ring.entries()) {
		const before = delta(ring[(i + ring.length - 1) % ring.length], corner);
		const after = delta(ring[(i + 1) % ring.length], corner);
		const d = dot(before, after);
		const product = norm2(before) * norm2(after);
		const reflex = cross(before, after) > 0n;
		const index = original.findIndex((point) => key(point) === key(corner));
		const inherited =
			index >= 0 &&
			onSide(
				ring[(i + ring.length - 1) % ring.length],
				corner,
				original[(index + original.length - 1) % original.length],
				2n
			) &&
			onSide(ring[(i + 1) % ring.length], corner, original[(index + 1) % original.length], 2n);
		if (inherited) {
			const cosine = Math.max(-1, Math.min(1, Number(d) / Math.sqrt(Number(product))));
			const unsigned = Math.acos(cosine) * (180 / Math.PI);
			inheritedAnglesDeg.push(reflex ? 360 - unsigned : unsigned);
		} else if (!reflex && d > 0n && 4n * d ** 2n > 3n * product) return;
	}
	return inheritedAnglesDeg;
}

export function aligned(divider: Point, tangent: Point) {
	const product = norm2(divider) * norm2(tangent);
	const bound = 2n * product - 4n * dot(divider, tangent) ** 2n;
	return bound >= 0n && bound ** 2n >= 3n * product ** 2n;
}

export function validateLot(
	ring: Ring,
	original: Ring,
	labels: readonly Label[],
	frame: Frame,
	input: SubdivisionInput,
	bisectors: readonly Ridge[] = []
): Omit<PlannedLot, 'id' | 'intervals' | 'lineage'> | SubdivisionGate {
	const { tier, policy } = input;
	const tolerance = BigInt(Math.ceil(policy.laneToleranceM / policy.quantumM));
	const within = (value: number, interval: readonly [number, number], slack: number) =>
		value >= interval[0] - slack && value <= interval[1] + slack;
	if (
		ring.length < 3 ||
		new Set(ring.map(key)).size !== ring.length ||
		edges(ring).some(([a, b]) => frame.length(delta(a, b)) < policy.minimumEdgeM)
	)
		return 'topology';
	const areaM2 = frame.area(ring);
	if (!within(areaM2, tier.areaM2, policy.overlapToleranceM2)) return 'dimensions';
	const box = boundingBox(convex(ring) ? ring : hull(ring));
	const aspect = Math.max(
		Number(box.width) / Number(box.depth),
		Number(box.depth) / Number(box.width)
	);
	if (aspect > tier.aspectMax) return 'aspect';
	const inheritedAnglesDeg = readAngles(ring, original);
	if (!inheritedAnglesDeg) return 'angles';
	const outline = ring.map(frame.read);
	const common = { outline, areaM2, aspect, inheritedAnglesDeg };
	if (input.mode === 'voronoi') {
		const axis = frame.snap([
			frame.origin[0] + input.fieldAxis[0],
			frame.origin[1] + input.fieldAxis[1]
		]);
		const measure = (direction: Point) => {
			const [lo, hi] = range(ring, direction);
			return (Number(hi - lo) * policy.quantumM) / Math.sqrt(Number(norm2(direction)));
		};
		const widthM = measure(axis);
		const depthM = measure(left(axis));
		return within(widthM, tier.widthM, policy.quantumM) &&
			within(depthM, tier.depthM, policy.quantumM)
			? { ...common, widthM, depthM }
			: 'dimensions';
	}
	for (const [a, b] of edges(ring)) {
		if (edges(original).some(([u, v]) => onSide(a, u, v, 2n) && onSide(b, u, v, 2n))) continue;
		if (bisectors.some(([corner, end]) => onSide(a, corner, end, 2n) && onSide(b, corner, end, 2n)))
			continue;
		for (const { a: u, b: v, source } of labels) {
			if (
				source.kind === 'lane' &&
				(onSide(a, u, v, tolerance) || onSide(b, u, v, tolerance)) &&
				!aligned(delta(b, a), delta(v, u))
			)
				return 'alignment';
		}
	}
	const groups = groupFronts(ring, labels, frame, tolerance);
	if (!groups.some(({ width }) => width >= tier.widthM[0] - policy.quantumM)) return 'access';
	const primary = groups.find(({ width }) => within(width, tier.widthM, policy.laneToleranceM));
	if (!primary) return 'dimensions';
	let remaining = primary.width / 2;
	let middle = primary.contacts[primary.contacts.length - 1];
	for (const contact of primary.contacts) {
		middle = contact;
		if (remaining < contact.length) break;
		remaining -= contact.length;
	}
	const midpoint = interpolate(
		frame.read(middle.a),
		frame.read(middle.b),
		remaining / middle.length
	);
	const normal = left(delta(middle.b, middle.a));
	const [, far] = range(ring, normal);
	const depthM =
		(Number(far - dot(middle.a, normal)) * policy.quantumM) / Math.sqrt(Number(norm2(normal)));
	if (!within(depthM, tier.depthM, policy.laneToleranceM)) return 'dimensions';
	let largest = 0;
	let frontage: PlannedLot['frontage'];
	for (const segment of primary.contacts) {
		const source = segment.label.source;
		if (source.kind !== 'lane') continue;
		const result = fittingRectangle(ring, segment, frame, input);
		if (!result || result.area <= largest) continue;
		const t = fraction(frame.snap(result.portal), segment.label.a, segment.label.b);
		const tap = interpolate(...source.centerline, t);
		// The legal mouth is on the reserved side, with the tap on or outside it.
		const direction = delta(segment.b, segment.a);
		const tapX = tap[0] - result.portal[0];
		const tapY = tap[1] - result.portal[1];
		if (
			Number(direction[0]) * tapY - Number(direction[1]) * tapX >
			Math.sqrt(Number(norm2(direction))) * policy.laneToleranceM
		)
			continue;
		const tapId = JSON.stringify([source.id, key(frame.snap(result.portal))]);
		largest = result.area;
		frontage = {
			logicalLaneId: source.logicalLaneId,
			side: source.side,
			midpoint,
			inwardDirection: [Number(normal[0]), Number(normal[1])],
			portal: {
				id: JSON.stringify([input.blockId, 'portal', tapId]),
				position: result.portal,
				intervalId: source.id
			},
			approach: {
				door: result.door,
				entranceEdge: [result.witness[0], result.witness[1]],
				tap,
				tapId,
				points: [result.door, result.portal, tap]
			},
			witness: result.witness,
			buildableFootprint: result.witness
		};
	}
	return frontage ? { ...common, widthM: primary.width, depthM, frontage } : 'fit';
}

export function stitch(ring: Ring, points: readonly Point[], tolerance = 0n) {
	return edges(ring).flatMap(([a, b]) => {
		const along = delta(b, a);
		return [
			a,
			...points
				.filter((p) => key(p) !== key(a) && key(p) !== key(b) && onSide(p, a, b, tolerance))
				.sort((u, v) => Number(dot(delta(u, v), along)))
		];
	});
}

export function incidence(
	regions: readonly { id: string; ring: Ring }[],
	labels: readonly Label[],
	frame: Frame
): ParcelInterval[][] | undefined {
	const sides = new Map<string, { row: number; side: number; a: Point; b: Point }[]>();
	for (const [row, { ring }] of regions.entries()) {
		for (const [side, [a, b]] of edges(ring).entries()) {
			const id = [key(a), key(b)].sort().join('/');
			const owner = { row, side, a, b };
			const list = sides.get(id);
			if (list) list.push(owner);
			else sides.set(id, [owner]);
		}
	}
	const rows: ParcelInterval[][] = regions.map(() => []);
	for (const [id, list] of sides) {
		const [first, second] = list;
		if (list.length > 2 || (second && (first.row === second.row || key(first.a) !== key(second.b))))
			return;
		for (const [index, { row, side, a, b }] of list.entries()) {
			const source = edgeLabel(a, b, labels, 2n)?.source;
			const neighbor = list[1 - index];
			const positionAt = (p: Point) => {
				if (source?.kind !== 'lane') return 0;
				const start = frame.snap(source.from);
				const end = frame.snap(source.to);
				return (
					source.chainageM[0] +
					fraction(p, start, end) * (source.chainageM[1] - source.chainageM[0])
				);
			};
			rows[row][side] = {
				id,
				points: [frame.read(a), frame.read(b)],
				kind: neighbor ? 'party' : (source?.kind ?? 'side'),
				...(source && { source }),
				...(source?.kind === 'lane' && { chainageM: [positionAt(a), positionAt(b)] as const }),
				...(neighbor && { neighborId: regions[neighbor.row].id })
			};
		}
	}
	return rows;
}
