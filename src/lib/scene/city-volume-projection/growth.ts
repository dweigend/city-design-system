import type { Vec3 } from '../../core/geometry';
import { move } from '../../core/object';
import type { CityGrowthRun, CityGrowthSnapshot } from '../../world/city-growth';
import { cityWindow, readCityGrid, type CitySite } from '../../world/city-site';
import { houseBodyCreaseRad, houseLevels } from '../house-projection';
import { projectMovement, projectTransitLine } from '../paths-projection';
import { districtSurfaces, type Drawable } from '../surface';
import { projectCityTerrain } from './terrain';

/** Projects dated stock in the City drawing style. Unchanged drawables keep their references. */
export function createCityGrowthProjection(site: CitySite, run: CityGrowthRun) {
	const { carrierSizeM, planFamily } = run.recipe;
	const { grid, plan } = readCityGrid(site, carrierSizeM, planFamily, run.seed);
	const frame = projectCityTerrain(site, grid, plan);
	const worldOrigin = /* Exact arithmetic: world XY origin. */ [0, 0] as const;
	const origin: Vec3 = [
		...frame.toLocal(...worldOrigin),
		/* Exact arithmetic: vertical datum stays in world meters. */ 0
	];
	const angle = -cityWindow(site, plan).bearing;
	const retained = houseLevels.pencil.surfaces.mass;
	const buildingShapes = new Map<string, Drawable['shape']>();
	const drawings = new Map<string, readonly Drawable[]>();

	function cached(key: string, draw: () => readonly Drawable[]) {
		let value = drawings.get(key);
		if (!value) {
			value = draw();
			drawings.set(key, value);
		}
		return value;
	}

	function buildings(snapshot: CityGrowthSnapshot) {
		return snapshot.buildings.flatMap(({ parts }) =>
			parts.flatMap((part) =>
				cached(JSON.stringify([part.id, part.phase]), () => {
					let shape = buildingShapes.get(part.id);
					if (!shape) {
						const object = {
							id: part.id,
							parts: [part],
							slots: [part.slot],
							footprint: frame.footprint,
							anchors: []
						};
						shape = move(object, origin, angle).parts[0].shape;
						buildingShapes.set(part.id, shape);
					}
					const surface = part.phase === 'addition' ? districtSurfaces.block : retained;
					return [{ id: part.id, shape, creaseAngleRad: houseBodyCreaseRad, ...surface }];
				})
			)
		);
	}

	function route(id: string, readPoints: () => readonly Vec3[], kind: 'trace' | 'bridge') {
		return cached(id, () =>
			projectMovement(
				{ nodes: [], edges: [{ id, points: readPoints(), kind }] },
				{ trace: 'trace', bridge: 'bridge' },
				frame
			).drawables.map((part) => ({ ...part, id: id + '/' + part.id }))
		);
	}

	return (snapshot: CityGrowthSnapshot): readonly Drawable[] => [
		...frame.drawables,
		...snapshot.lanes.flatMap(({ id, points }) =>
			route(id, () => points.map(([x, y]): Vec3 => [x, y, site.sampleGround(x, y).height]), 'trace')
		),
		...snapshot.crossings.flatMap(({ parts }) =>
			parts.flatMap(({ id, kind, points }) =>
				kind === 'deck' ? route(id, () => points, 'bridge') : []
			)
		),
		...snapshot.rail.flatMap(({ id, line }) => {
			const stations = snapshot.stations
				.filter(({ railId }) => railId === id)
				.map(({ station }) => station);
			return cached(
				JSON.stringify([id, stations.length]),
				() => projectTransitLine({ ...line, stations }, frame).drawables
			);
		}),
		...buildings(snapshot)
	];
}
