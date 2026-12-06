import type { Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readSinkFaces, worldBodyFrame, type BodyPatch } from '../../domain/module-body';
import type { ArchitectureSlot } from './slots';
import type { BodyModelGeometry, TaggedBodyFace } from './body-model';
import type { BodyState } from './body-state';
import type { ResolvedShell } from './shell-state';

export const bodySlot = 'module' satisfies ArchitectureSlot;

export const guestSlot = 'guest' satisfies ArchitectureSlot;
const shellSlots = { plate: 'shell', coping: 'coping', collar: 'collar' } as const satisfies Record<
	ResolvedShell['geometry']['pieces'][number]['kind'],
	ArchitectureSlot
>;

/** Exposed shell faces. A cut plate face keeps its source and names its cuts; collar faces
 * carry the opening they frame. */
export function readShellFaces(shells: readonly ResolvedShell[]): TaggedBodyFace[] {
	return shells.flatMap(({ geometry: { body, frame, pieces } }) =>
		pieces.flatMap(({ id: piece, kind, facesM, opening }) =>
			facesM
				.filter(({ exposed }) => exposed)
				.map(({ face, outerM, holesM, cuts }) => {
					const source = { body, face: `${piece}/${face}` };
					const id = cuts?.length ? { body, face: encodeKey([source.face, ...cuts]) } : source;
					return {
						id,
						source,
						parent: body,
						slot: shellSlots[kind],
						role: kind === 'collar' ? ('collar' as const) : ('shell' as const),
						frame,
						opening: opening ?? null,
						...(cuts?.length && { cut: cuts.at(-1) }),
						outerM,
						holesM: holesM ?? []
					};
				})
		)
	);
}
export const pocketSlot = 'pocket' satisfies ArchitectureSlot;

export function tagLoft(
	{ body, facesM }: NonNullable<BodyModelGeometry['spanSolids']>[number],
	role: 'span' | 'support',
	owner: string,
	piece: string
): TaggedBodyFace[] {
	// readSpanLoft emits the two end caps, followed by sides in boundary order.
	return facesM.map((outerM, index) => {
		const face =
			index === 0
				? 'from'
				: index === 1
					? 'to'
					: `side/${index - /* Exact arithmetic: the two cap faces. */ 2}`;
		return tagAttachment(body, encodeKey([owner, piece, face]), role, outerM);
	});
}

export function tagAttachment(
	body: string,
	face: string,
	role: 'span' | 'support',
	outerM: readonly Vec3[]
): TaggedBodyFace {
	const id = { body, face };
	return {
		id,
		source: id,
		parent: body,
		role,
		frame: worldBodyFrame.frame,
		slot: role,
		opening: null,
		outerM,
		holesM: []
	};
}

function tagBodyPatch(
	body: string,
	frame: string,
	slot: ArchitectureSlot,
	{ id: face, inset, holes, physical }: BodyPatch
): TaggedBodyFace {
	const pocket = Boolean(physical?.pocket);
	return {
		id: { body, face },
		source: { body, face: physical?.source ?? face },
		parent: body,
		slot: pocket ? pocketSlot : slot,
		role: pocket ? 'pocket' : 'exterior',
		frame,
		opening: physical?.opening ?? null,
		outerM: inset,
		holesM: holes ?? [],
		...(physical && { cut: physical.cut })
	};
}

export function readTaggedFaces({
	bodies,
	placementFrames,
	sinkMaterials,
	sinks,
	pierces,
	openings
}: BodyState) {
	const guests = new Set([...(sinks ?? []), ...(pierces ?? [])].map(({ guest }) => guest));
	const entrances = new Set(openings?.map(({ id }) => id));
	const materials = new Map(sinkMaterials?.map((material) => [material.id, material]));
	return bodies.flatMap(({ id: body, patches, inserted, physical }): readonly TaggedBodyFace[] => {
		const material = materials.get(body);
		const slot = guests.has(body) || (inserted && physical) ? guestSlot : bodySlot;
		if (material)
			return readSinkFaces(material, sinkMaterials ?? []).map(({ cut, ...face }) => ({
				...face,
				parent: body,
				slot: face.role === 'pocket' ? pocketSlot : slot,
				frame: material.frame.frame,
				opening: cut && entrances.has(cut) ? cut : null,
				...(cut && { cut })
			}));
		const frame = placementFrames?.get(body) ?? worldBodyFrame.frame;
		return patches.map((patch) => tagBodyPatch(body, frame, slot, patch));
	});
}
