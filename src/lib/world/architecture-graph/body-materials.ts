import type { ResolvedBodySpan } from './body-model';
import type { ResolvedSpanSupport } from './span-supports';
import type { PhysicalBearing } from '../architecture-structure';
import { readShellMaterials, type ResolvedShell } from './shell-state';
import { readSinkSolids, type ModuleBody, type SinkMaterial } from '../../domain/module-body';

export type BodyMaterials = Readonly<{
	bodies: readonly ModuleBody[];
	sinkMaterials?: readonly SinkMaterial[];
}>;

/** Reads the material remaining in each occupied body after declared cuts. */
export function readBodyMaterials({ bodies, sinkMaterials }: BodyMaterials) {
	const cut = new Map(sinkMaterials?.map((material) => [material.id, material]));
	return bodies.flatMap(({ id, patches, physical }) => {
		const material = cut.get(id);
		if (physical) return physical.pieces.map((facesM) => ({ body: id, facesM }));
		return material
			? readSinkSolids(material)
			: [{ body: id, facesM: patches.map(({ inset }) => inset) }];
	});
}

type AttachedMaterials = Readonly<{
	spans?: readonly ResolvedBodySpan[];
	supports?: readonly ResolvedSpanSupport[];
	shells?: readonly ResolvedShell[];
	physicalBearings?: readonly PhysicalBearing[];
}>;

/** Reads the material a later attachment needs to clear. */
export function readAttachedMaterials(state: AttachedMaterials) {
	return [
		...(state.spans?.flatMap(({ material, supports }) => [
			...material,
			...supports.map((support) => support.material)
		]) ?? []),
		...(state.supports?.map(({ material }) => material) ?? []),
		...(state.physicalBearings?.flatMap(({ material }) => material ?? []) ?? []),
		...readShellMaterials(state.shells)
	];
}
