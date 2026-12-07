import { mesh } from '../../core/mesh';
import { channelPolygons, type Valley } from '../../domain/valley';
import { landscape } from '../surface';

/** Projects the trunk channel aligned to the horizontal axis of the valley plan. */
export function projectMeander(valley: Valley) {
	const channel = mesh();
	const trunk = valley.reaches.filter((reach) => reach.trunk);
	const cosine = Math.cos(valley.course.bearing);
	const sine = Math.sin(valley.course.bearing);
	for (const polygon of channelPolygons(trunk)) {
		const positions = polygon.flatMap(([x, y, z]) => [
			x * cosine + y * sine,
			y * cosine - x * sine,
			z
		]);
		const indices: number[] = [];
		// Each channel strip or cap is convex.
		for (let i = 1; i < polygon.length - 1; i++)
			indices.push(/* Exact arithmetic: the fan starts at the first vertex. */ 0, i, i + 1);
		channel.append({ kind: 'mesh', positions, indices });
	}
	const shape = channel.shape();
	return shape ? [{ id: 'meander', shape, ...landscape.water }] : [];
}
