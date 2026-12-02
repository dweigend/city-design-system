import { PlaceableObject } from '$lib/core/object';
import { resolveInput } from '$lib/core/params';
import { resolveSurfaces } from '$lib/scene/surface';
import type { createMeshRegistry } from './codec';

/** Only these static public entries and named capabilities are available to preset source. */
export function codeModules(meshes: ReturnType<typeof createMeshRegistry>) {
	return {
		'$lib/core/object': {
			PlaceableObject: Object.freeze({
				create: (object: PlaceableObject) => meshes.add(PlaceableObject.create(object)),
				isValidated: PlaceableObject.isValidated
			})
		},
		'$lib/core/params': { resolveInput },
		'$lib/scene/surface': {
			resolveSurfaces: (...[object, surfaces]: Parameters<typeof resolveSurfaces>) => {
				if (PlaceableObject.isValidated(object)) meshes.add(object);
				return resolveSurfaces(object, surfaces);
			}
		}
	} as const;
}
