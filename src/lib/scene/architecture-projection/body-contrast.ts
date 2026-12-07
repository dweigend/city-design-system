import { Box3, Vector3 } from 'three';
import { resolveExtrusionProfile, type Shape } from '../../core/object';
import { readSurfaceContact, type Drawable } from '../surface';

const bodyTones = [
	'--scheme-body-1',
	'--scheme-body-2',
	'--scheme-body-3',
	'--scheme-body-4'
] as const;
type BodyTone = (typeof bodyTones)[number];

type Body = { bounds: Box3; neighbors: Set<Body>; tone?: BodyTone };

function readBodyId({ id }: Drawable): string | undefined {
	if (id.startsWith('module/')) return id.slice('module/'.length);
	// Face projection encodes a body and slot as a JSON tuple.
	const parent = /^\[("(?:[^"\\]|\\.)*"),"module"\]$/.exec(id)?.[1];
	if (parent === undefined) return;
	try {
		return JSON.parse(parent) as string;
	} catch {
		return undefined;
	}
}

function hasInteractiveOverlay({ surfaceRole, finish }: Drawable) {
	return surfaceRole === 'diagnostic' || finish === 'glass';
}

function addShapeBounds(bounds: Box3, shape: Shape) {
	const point = new Vector3();
	if (shape.kind === 'mesh') {
		for (const index of shape.indices) {
			const vertex = index * /* Exact arithmetic: three coordinates per vertex. */ 3;
			bounds.expandByPoint(point.fromArray(shape.positions, vertex));
		}
		return;
	}
	const { ring, base, top } = resolveExtrusionProfile(shape);
	for (const [x, y] of ring) {
		bounds.expandByPoint(point.set(x, y, base));
		bounds.expandByPoint(point.set(x, y, top));
	}
}

function groupBodies(drawables: readonly Drawable[]) {
	const bodies = new Map<string, Body>();
	for (const drawable of drawables) {
		const id = readBodyId(drawable);
		if (id === undefined) continue;
		let body = bodies.get(id);
		if (!body) {
			body = { bounds: new Box3(), neighbors: new Set() };
			bodies.set(id, body);
		}
		addShapeBounds(body.bounds, drawable.shape);
	}
	return bodies;
}

function connectBodies(bodies: readonly Body[]) {
	const allBounds = bodies.map(({ bounds }) => bounds);
	for (const [index, body] of bodies.entries()) {
		for (let next = index + 1; next < bodies.length; next++) {
			const neighbor = bodies[next];
			if (!readSurfaceContact(body.bounds, neighbor.bounds, allBounds)) continue;
			body.neighbors.add(neighbor);
			neighbor.neighbors.add(body);
		}
	}
}

function neighborToneCounts(body: Body) {
	const counts = new Map<BodyTone, number>();
	for (const { tone } of body.neighbors)
		if (tone !== undefined) counts.set(tone, (counts.get(tone) ?? 0) + 1);
	return counts;
}

function tryColor(
	bodies: readonly Body[],
	index = /* Exact arithmetic: start with the first body. */ 0
): boolean {
	const body = bodies[index];
	if (!body) return true;
	const counts = neighborToneCounts(body);
	for (const tone of bodyTones) {
		if (counts.has(tone)) continue;
		body.tone = tone;
		if (tryColor(bodies, index + 1)) return true;
	}
	body.tone = undefined;
	return false;
}

function repairColoring(bodies: readonly Body[], conflicts: readonly Body[]) {
	const checked = new Set<Body>();
	for (const body of conflicts) {
		if (checked.has(body)) continue;
		const component = new Set([body]);
		for (const member of component)
			for (const neighbor of member.neighbors) component.add(neighbor);
		for (const member of component) checked.add(member);
		// Four-color a low-degree component even when the first greedy pass cannot. A
		// five-clique cannot fit the palette. Dense components keep the least-conflict pass.
		const ordered = bodies.filter((member) => component.has(member));
		if (ordered.some(({ neighbors }) => neighbors.size > bodyTones.length)) continue;
		const greedy = ordered.map(({ tone }) => tone);
		for (const member of ordered) member.tone = undefined;
		if (!tryColor(ordered)) ordered.forEach((member, index) => (member.tone = greedy[index]));
	}
}

/** Chooses base tones by body ID and 3D neighbor adjacency, then retains any interactive overlay. */
export function paintBodyContrast(drawables: readonly Drawable[]): readonly Drawable[] {
	const byId = groupBodies(drawables);
	const bodies = [...byId].sort(([a], [b]) => (a < b ? -1 : Number(a > b))).map(([, body]) => body);
	connectBodies(bodies);
	const conflicts: Body[] = [];
	for (const body of bodies) {
		const counts = neighborToneCounts(body);
		const tone = bodyTones.find((color) => !counts.has(color));
		if (tone === undefined) conflicts.push(body);
		body.tone =
			tone ??
			bodyTones.reduce((best, color) =>
				(counts.get(color) ?? 0) < (counts.get(best) ?? 0) ? color : best
			);
	}
	repairColoring(bodies, conflicts);
	return drawables.map((drawable) => {
		const id = readBodyId(drawable);
		const color = id === undefined ? undefined : byId.get(id)?.tone;
		return !color || hasInteractiveOverlay(drawable) || color === drawable.color
			? drawable
			: { ...drawable, color };
	});
}
