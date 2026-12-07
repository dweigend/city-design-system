import type { Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { ModuleBody } from './body';
import type { BodyFaceRef } from './body-model';
import type { BodyPatch } from './body-patch';
import { readSinkFaces, type SinkMaterial, type SinkSolid } from './insert';
import { worldBodyFrame } from './local-frame';
import type { ShellGeometry } from './shell';

/** The geometric or structural role of a resolved body face. */
export type BodyFaceRole =
	'exterior' | 'pocket' | 'reveal' | 'joint' | 'collar' | 'shell' | 'span' | 'support';

/** One measured planar surface in world metres with ordered outer and hole loops. */
export type BodyFace<TSlot extends string = string> = Readonly<{
	id: BodyFaceRef;
	slot: TSlot;
	role: BodyFaceRole;
	parent: string;
	frame: string;
	source: BodyFaceRef;
	opening: string | null;
	/** Authored operation that produced a pocket face or exterior remnant. */
	cut?: string;
	outerM: readonly Vec3[];
	holesM: readonly (readonly Vec3[])[];
}>;

type BodyFaceContext<TSlot extends string> = Readonly<{
	frame: string;
	slot: TSlot;
	pocketSlot: TSlot;
	sink?: Readonly<{
		material: SinkMaterial;
		materials: readonly SinkMaterial[];
		openingIds: ReadonlySet<string>;
	}>;
}>;

function readPatchFace<TSlot extends string>(
	body: string,
	{ frame, slot, pocketSlot }: BodyFaceContext<TSlot>,
	{ id: face, inset, holes, physical }: BodyPatch
): BodyFace<TSlot> {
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

/** Reads ordered body patches or exposed sink material in world metres. Sink openings are
 * limited to the caller's known opening IDs, and pockets take precedence over the body slot. */
export function readBodyFaces<TSlot extends string>(
	{ id: body, patches }: Pick<ModuleBody, 'id' | 'patches'>,
	context: BodyFaceContext<TSlot>
): BodyFace<TSlot>[] {
	const { sink, slot, pocketSlot } = context;
	if (!sink) return patches.map((patch) => readPatchFace(body, context, patch));

	const { material, materials, openingIds } = sink;
	return readSinkFaces(material, materials).map(({ cut, ...face }) => ({
		...face,
		parent: body,
		slot: face.role === 'pocket' ? pocketSlot : slot,
		frame: material.frame.frame,
		opening: cut && openingIds.has(cut) ? cut : null,
		...(cut && { cut })
	}));
}

const shellSlots = { plate: 'shell', coping: 'coping', collar: 'collar' } as const;
type ShellFaceSlot = (typeof shellSlots)[keyof typeof shellSlots];

/** Reads exposed shell faces in piece order. Cut faces retain their source and ordered cut
 * chain in the ID, and collar faces carry the opening they frame. */
export function readShellFaces({ body, frame, pieces }: ShellGeometry): BodyFace<ShellFaceSlot>[] {
	return pieces.flatMap(({ id: piece, kind, facesM, opening }) =>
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
	);
}

type AttachmentRole = 'span' | 'support';

function attachmentFace(
	body: string,
	face: string,
	role: AttachmentRole,
	outerM: readonly Vec3[]
): BodyFace<AttachmentRole> {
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

/** Reads a loft's two end caps followed by the sides in boundary order. */
export function readLoftFaces(
	{ body, facesM }: SinkSolid,
	role: AttachmentRole,
	owner: string,
	piece: string
): BodyFace<AttachmentRole>[] {
	return facesM.map((outerM, index) => {
		const face =
			index === 0
				? 'from'
				: index === 1
					? 'to'
					: `side/${index - /* Exact arithmetic: the two cap faces. */ 2}`;
		return attachmentFace(body, encodeKey([owner, piece, face]), role, outerM);
	});
}

/** Reads a physical attachment's world-space loops under their existing face keys. */
export function readAttachmentFaces(
	{ body, facesM, faceKeys }: SinkSolid & Readonly<{ faceKeys: readonly string[] }>,
	role: AttachmentRole
): BodyFace<AttachmentRole>[] {
	if (facesM.length !== faceKeys.length) {
		throw new RangeError(
			`Expected one face key per attachment loop (${facesM.length} loops, ${faceKeys.length} keys)`
		);
	}
	return facesM.map((outerM, index) => {
		const faceKey = faceKeys[index];
		if (faceKey === undefined) throw new RangeError(`Missing face key at index ${index}`);
		return attachmentFace(body, faceKey, role, outerM);
	});
}
