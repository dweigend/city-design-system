import type { Vec3 } from '../../../../../../lib/core/geometry';
import type { Drawable } from '../../../../../../lib/scene/surface';
import { deckDetail, openings, type Nest2Params, type VolumeSpec } from '../NEST2/config';
import {
	chuteDrawables,
	chuteLine,
	deckDrawables,
	hollowSolids,
	looks,
	wedgeDrawable
} from '../NEST2/house';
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
} from '../NEST2/insert';

/** A core as the R2 rules read it: host blocks, the volumes they emit and dark recesses. Any
 * core — th-12, th-26 or a seeded one — has this shape; the shell rules read nothing else. */
export type Nest3Core = Readonly<{
	id: string;
	hosts: readonly Readonly<{ id: string; box: Box3; color: Token }>[];
	volumes: readonly VolumeSpec[];
	/** Recessed openings: host, face and rectangle in the face's own (u, v) axes. */
	recesses?: readonly Readonly<{ host: string; face: Face; rect: readonly number[] }>[];
}>;

/** The joint bounds of the core hosts: B_core. */
export const coreBounds = (core: Nest3Core): Box3 => boundsOf(core.hosts.map(({ box }) => box));

export const hostBox = (core: Nest3Core, id: string): Box3 => {
	const host = core.hosts.find((h) => h.id === id);
	if (!host) throw new RangeError(`Unknown host "${id}" in core "${core.id}"`);
	return host.box;
};

export type PlacedVolume = Readonly<{
	spec: VolumeSpec;
	box: Box3;
	pierce: boolean;
	/** Inner shell face S_in the volume crosses. */
	sIn?: number;
	/** The box the shell opening is cut for (the chute: its section at the wall). */
	cutBox?: Box3;
}>;

/** Regelblatt step 3 (drawing): hosts carved by every inserted volume with a shadow seam, the
 * recesses with dark backs, and the volumes themselves. */
export type VolumePiece = Box3 | Extract<Drawable['shape'], { kind: 'mesh' }>;

function meshPieces(drawables: readonly Drawable[]): VolumePiece[] {
	return drawables.flatMap(({ shape }) => (shape.kind === 'mesh' ? [shape] : []));
}

export function renderCore(core: Nest3Core, placed: readonly PlacedVolume[], p: Nest2Params) {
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
		hosts.set(
			host,
			carveVolume(
				hosts.get(host)!,
				withAxis(cut, ax, Math.min(back, plane + s), Math.max(back, plane + s))
			)
		);
		dark.push(withAxis(cut, ax, Math.min(back, back + s * 0.02), Math.max(back, back + s * 0.02)));
	}
	const volumes = placed.map(
		({
			spec,
			box
		}): {
			id: string;
			drawables: Drawable[];
			pieces: readonly VolumePiece[];
			rampJunction?: readonly [Vec3, Vec3];
		} => {
			const drawables: Drawable[] = [];
			const [ax, s] = faceAxis(spec.face);
			const hb = hostBox(core, spec.host);
			const hostFace = s > 0 ? hi(hb, ax) : lo(hb, ax);
			const depth = s * (hostFace - (s > 0 ? lo(box, ax) : hi(box, ax)));
			if (spec.kind === 'chute') {
				const back = hostFace - s * depth;
				const mouth = withAxis(box, ax, Math.min(back, hostFace + s), Math.max(back, hostFace + s));
				const m: Box3 = [mouth[0], mouth[1], mouth[2], mouth[3], 0.2, hi(box, 2) + 0.3];
				hosts.set(spec.host, carveVolume(hosts.get(spec.host)!, m));
				dark.push(
					withAxis(m, ax, Math.min(back, back + s * 0.02), Math.max(back, back + s * 0.02))
				);
				const drawables = chuteDrawables(spec, box);
				const { yTop, topZ } = chuteLine(box);
				return {
					id: spec.id,
					drawables,
					pieces: meshPieces(drawables),
					rampJunction: [
						[box[0], yTop, topZ],
						[box[1], yTop, topZ]
					]
				};
			}
			if (spec.kind === 'wedge') {
				const drawables = [wedgeDrawable(spec, box)];
				return { id: spec.id, drawables, pieces: meshPieces(drawables) };
			}
			const result = insert(
				solid(spec.id, looks(spec.color), box),
				hosts.get(spec.host)!,
				Math.max(0, depth),
				spec.face,
				{
					clearanceM: p.seamClearanceM,
					planeM: hostFace
				}
			);
			hosts.set(spec.host, result.host);
			const guest = result.guest.boxes[0];
			let pieces: readonly Box3[] = [guest];
			if (spec.kind === 'hollow') {
				const solids = hollowSolids(spec.id, spec, guest);
				pieces = solids.flatMap(({ boxes }) => boxes);
				drawables.push(...solids.flatMap(emitWeldedSolid));
			} else if (spec.role === 'roof') {
				const holes = deckDetail.skylights.map(([x0, x1, y0, y1]): Box3 => [
					x0,
					x1,
					y0,
					y1,
					lo(guest, 2),
					hi(guest, 2)
				]);
				pieces = carveVolume(result.guest, ...holes).boxes;
				drawables.push(...deckDrawables(spec, guest));
			} else {
				drawables.push(...emitWeldedSolid(result.guest));
			}
			return { id: spec.id, drawables, pieces };
		}
	);
	const hostBodies = [...hosts].map(([id, host]) => ({ id, drawables: emitWeldedSolid(host) }));
	const reveals = emitWeldedSolid(solid('reveals', looks('--nest-door'), ...dark));
	return {
		hosts: hostBodies,
		volumes,
		drawables: [
			...volumes.flatMap((body) => body.drawables),
			...hostBodies.flatMap((body) => body.drawables),
			...reveals
		]
	};
}
