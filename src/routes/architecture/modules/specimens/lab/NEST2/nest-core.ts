import type { Drawable } from '../../../../../../lib/scene/surface';
import { core as th12Hosts, openings, volumes as th12Volumes, type Nest2Params, type VolumeSpec } from './config';
import {
	chuteDrawables,
	chuteLine,
	deckDrawables,
	hollowSolids,
	looks,
	wedgeDrawable
} from './house';
import {
	boundsOf,
	carveVolume,
	emitWeldedSolid,
	faceAxis,
	hi,
	insert,
	lo,
	solid,
	withAxis,
	type Box3,
	type Face,
	type Solid,
	type Token
} from './insert';

/** A core as the R2 rules read it: host blocks, the volumes they emit and dark recesses. Any
 * core — th-12, th-26 or a seeded one — has this shape; the shell rules read nothing else. */
export type Nest2Core = Readonly<{
	id: string;
	hosts: readonly Readonly<{ id: string; box: Box3; color: Token }>[];
	volumes: readonly VolumeSpec[];
	/** Recessed openings: host, face and rectangle in the face's own (u, v) axes. */
	recesses?: readonly Readonly<{ host: string; face: Face; rect: readonly number[] }>[];
}>;

/** The joint bounds of the core hosts: B_core. */
export const coreBounds = (core: Nest2Core): Box3 => boundsOf(core.hosts.map(({ box }) => box));

export const hostBox = (core: Nest2Core, id: string): Box3 => {
	const host = core.hosts.find((h) => h.id === id);
	if (!host) throw new RangeError(`Unknown host "${id}" in core "${core.id}"`);
	return host.box;
};

/** th-12 as a Nest2Core (house facts only). */
export const th12Core: Nest2Core = {
	id: 'th-12',
	hosts: [
		{ id: 'main', box: th12Hosts.main, color: '--nest-salmon' },
		{ id: 'annex', box: th12Hosts.annex, color: '--nest-terracotta' },
		{ id: 'bone', box: th12Hosts.bone, color: '--nest-bone' },
		{ id: 'upperYellow', box: th12Hosts.upperYellow, color: '--nest-yellow' }
	],
	volumes: th12Volumes,
	recesses: [
		{ host: 'main', face: '-y', rect: openings.door },
		{ host: 'main', face: '-y', rect: openings.window },
		{ host: 'annex', face: '-y', rect: openings.annexDoor },
		{ host: 'bone', face: '-x', rect: openings.boneOpening }
	]
};

/** What a shell rule tells the placement: where its inner face S_in lies along a face from a
 * sample point, and how to keep a non-piercing box inside it. */
export type ShellProbe = Readonly<{
	/** The inner shell face along `face` for a ray from `point`, or undefined without a wall. */
	wallAt: (face: Face, point: readonly [number, number, number]) => number | undefined;
	clampInside: (box: Box3, face: Face) => Box3;
}>;

export type PlacedVolume2 = Readonly<{
	spec: VolumeSpec;
	box: Box3;
	pierce: boolean;
	/** Inner shell face S_in the volume crosses. */
	sIn?: number;
	/** The box the shell opening is cut for (the chute: its section at the wall). */
	cutBox?: Box3;
}>;

/** The pierce rule: declarative by face, role and head length. */
export function selectsPierce(spec: VolumeSpec, p: Nest2Params): boolean {
	const rule = p.pierceSelection;
	return rule.faces.includes(spec.face) && rule.roles.includes(spec.role) && spec.headM >= rule.minHeadM;
}

/** The sample point of a volume: its section centre across the face axis, its base for a
 * horizontal face (volumes rest on their base), on the host face along the axis. */
function samplePoint(spec: VolumeSpec, hostFace: number): [number, number, number] {
	const [ax] = faceAxis(spec.face);
	const point: [number, number, number] = [0, 0, 0];
	for (let a = 0; a < 3; a++) point[a] = (lo(spec.section, a) + hi(spec.section, a)) / 2;
	if (ax !== 2) point[2] = lo(spec.section, 2) + 1e-3;
	point[ax] = hostFace;
	return point;
}

/** Regelblatt step 3: a piercing volume ends `pierceRatio · head` beyond S_in; its inner end
 * sits `insertDepthM` in its host (deeper when needed to keep the head length). Non-piercing
 * volumes reach `head` beyond the core and are clamped inside S_in. */
export function placeVolumes(core: Nest2Core, p: Nest2Params, probe: ShellProbe): PlacedVolume2[] {
	const B = coreBounds(core);
	return core.volumes.map((spec) => {
		const [ax, s] = faceAxis(spec.face);
		const host = hostBox(core, spec.host);
		const hostFace = s > 0 ? hi(host, ax) : lo(host, ax);
		const sIn = probe.wallAt(spec.face, samplePoint(spec, hostFace));
		const pierce = selectsPierce(spec, p) && sIn !== undefined;
		let inner = hostFace - s * (spec.depthM ?? p.insertDepthM);
		let outer: number;
		if (pierce) {
			outer = sIn! + s * p.pierceRatio * spec.headM;
			if (spec.kind !== 'chute' && s * (outer - inner) < spec.headM) inner = outer - s * spec.headM;
		} else {
			outer = (ax === 2 ? hostFace : s > 0 ? hi(B, ax) : lo(B, ax)) + s * spec.headM;
		}
		let box = withAxis(spec.section, ax, Math.min(inner, outer), Math.max(inner, outer));
		if (!pierce) {
			box = probe.clampInside(box, spec.face);
			return { spec, box, pierce };
		}
		const cutBox = spec.kind === 'chute' ? chuteCutAt(box, sIn!, p.wallThicknessM) : box;
		return { spec, box, pierce, sIn, cutBox };
	});
}

function chuteCutAt(box: Box3, sIn: number, t: number): Box3 {
	const { floorAt } = chuteLine(box);
	const top = Math.max(floorAt(sIn), floorAt(sIn - t)) + 0.45;
	return [box[0], box[1], sIn - t - 0.3, sIn + 0.3, -0.2, top];
}

/** Regelblatt step 3 (drawing): hosts carved by every inserted volume with a shadow seam, the
 * recesses with dark backs, and the volumes themselves. */
export function renderCore(core: Nest2Core, placed: readonly PlacedVolume2[], p: Nest2Params): Drawable[] {
	const hosts = new Map<string, Solid>(
		core.hosts.map(({ id, box, color }) => [id, solid(id, looks(color), box)])
	);
	const dark: Box3[] = [];
	const r = openings.recessM;
	for (const { host, face, rect } of core.recesses ?? []) {
		const [ax, s] = faceAxis(face);
		const hb = hostBox(core, host);
		const plane = s > 0 ? hi(hb, ax) : lo(hb, ax);
		const [ua, va] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
		let cut: Box3 = [0, 0, 0, 0, 0, 0];
		cut = withAxis(cut, ua, rect[0], rect[1]);
		cut = withAxis(cut, va, rect[2], rect[3]);
		const back = plane - s * r;
		hosts.set(host, carveVolume(hosts.get(host)!, withAxis(cut, ax, Math.min(back, plane + s), Math.max(back, plane + s))));
		dark.push(withAxis(cut, ax, Math.min(back, back + s * 0.02), Math.max(back, back + s * 0.02)));
	}
	const drawables: Drawable[] = [];
	for (const { spec, box } of placed) {
		const [ax, s] = faceAxis(spec.face);
		const hb = hostBox(core, spec.host);
		const hostFace = s > 0 ? hi(hb, ax) : lo(hb, ax);
		const depth = s * (hostFace - (s > 0 ? lo(box, ax) : hi(box, ax)));
		if (spec.kind === 'chute') {
			const back = hostFace - s * depth;
			const mouth = withAxis(box, ax, Math.min(back, hostFace + s), Math.max(back, hostFace + s));
			const m: Box3 = [mouth[0], mouth[1], mouth[2], mouth[3], 0.2, hi(box, 2) + 0.3];
			hosts.set(spec.host, carveVolume(hosts.get(spec.host)!, m));
			dark.push(withAxis(m, ax, Math.min(back, back + s * 0.02), Math.max(back, back + s * 0.02)));
			drawables.push(...chuteDrawables(spec, box));
			continue;
		}
		if (spec.kind === 'wedge') {
			drawables.push(wedgeDrawable(spec, box));
			continue;
		}
		const result = insert(solid(spec.id, looks(spec.color), box), hosts.get(spec.host)!, Math.max(0, depth), spec.face, {
			clearanceM: p.seamClearanceM,
			planeM: hostFace
		});
		hosts.set(spec.host, result.host);
		const guest = result.guest.boxes[0];
		if (spec.kind === 'hollow')
			for (const part of hollowSolids(spec.id, spec, guest)) drawables.push(...emitWeldedSolid(part));
		else if (spec.role === 'roof') drawables.push(...deckDrawables(spec, guest));
		else drawables.push(...emitWeldedSolid(result.guest));
	}
	for (const host of hosts.values()) drawables.push(...emitWeldedSolid(host));
	drawables.push(...emitWeldedSolid(solid('reveals', looks('--nest-door'), ...dark)));
	return drawables;
}
