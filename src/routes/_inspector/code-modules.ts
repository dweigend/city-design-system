import { mesh } from '$lib/core/mesh';
import { measureRiver } from '$lib/domain/river-metrics';
import { channelPolygons, Valley } from '$lib/domain/valley';
import { projectValley, readValleyKpis } from '$lib/scene/valley-projection';
import { PlaceableObject } from '$lib/core/object';
import { createBlockInputs, resolveInput, resolveParams } from '$lib/core/params';
import { readSurfaceLevelName } from '$lib/domain/material';
import { landscape, resolveSurfaces } from '$lib/scene/surface';
import type { createMeshRegistry } from './codec';

/** Only these static public entries and named capabilities are available to preset source. */
export function codeModules(meshes: ReturnType<typeof createMeshRegistry>) {
	return {
		'$lib/core/mesh': { mesh },
		'$lib/core/object': {
			PlaceableObject: Object.freeze({
				create: (object: PlaceableObject) => meshes.add(PlaceableObject.create(object)),
				isValidated: PlaceableObject.isValidated
			})
		},
		'$lib/core/params': { createBlockInputs, resolveInput, resolveParams },
		'$lib/domain/material': { readSurfaceLevelName },
		'$lib/domain/river-metrics': { measureRiver },
		'$lib/domain/valley': { Valley: Object.freeze({ create: Valley.create }), channelPolygons },
		'$lib/scene/valley-projection': {
			projectValley: (...args: Parameters<typeof projectValley>) => {
				const projection = projectValley(...args);
				meshes.add(projection.object);
				return projection;
			},
			readValleyKpis
		},
		'$lib/scene/surface': {
			landscape: Object.freeze({ water: landscape.water }),
			resolveSurfaces: (...[object, surfaces]: Parameters<typeof resolveSurfaces>) => {
				if (PlaceableObject.isValidated(object)) meshes.add(object);
				return resolveSurfaces(object, surfaces);
			}
		}
	} as const;
}
