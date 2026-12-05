import { readSinkSolids, type ModuleBody, type SinkMaterial } from '../../domain/module-body';

export type BodyMaterials = Readonly<{
	bodies: readonly ModuleBody[];
	sinkMaterials?: readonly SinkMaterial[];
}>;

/** Reads the material remaining in each occupied body after declared cuts. */
export function readBodyMaterials({ bodies, sinkMaterials }: BodyMaterials) {
	const cut = new Map(sinkMaterials?.map((material) => [material.id, material]));
	return bodies.flatMap(({ id, patches }) => {
		const material = cut.get(id);
		return material
			? readSinkSolids(material)
			: [{ body: id, facesM: patches.map(({ inset }) => inset) }];
	});
}
