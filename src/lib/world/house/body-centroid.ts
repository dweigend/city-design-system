import {
	crossProduct,
	displacement,
	dotProduct,
	scaled,
	sum,
	type Vec3
} from '../../core/geometry';
import { readBodySolids } from './body-collision';
import { readBodyBounds, type PlacedBody } from './body-state';

export function readBodyCentroid(body: PlacedBody): Vec3 {
	const { min, max } = readBodyBounds(body);
	const reference = scaled(sum(min, max), 1 / 2);
	let signedVolume = 0;
	let moment: Vec3 = /* Exact arithmetic: accumulated first moment starts at the origin. */ [
		0, 0, 0
	];
	for (const solid of readBodySolids(body)) {
		for (const face of solid) {
			const first = displacement(reference, face[0]);
			for (const [index, corner] of face.slice(1, -1).entries()) {
				const second = displacement(reference, corner);
				const third = displacement(
					reference,
					face[index + /* Exact arithmetic: third fan vertex. */ 2]
				);
				// The common tetrahedron volume factor cancels when dividing moments.
				const weight = dotProduct(first, crossProduct(second, third));
				const center = scaled(
					sum(first, sum(second, third)),
					/* Exact arithmetic: four tetrahedron vertices, including the origin. */ 1 / 4
				);
				signedVolume += weight;
				moment = sum(moment, scaled(center, weight));
			}
		}
	}
	return signedVolume ? sum(reference, scaled(moment, 1 / signedVolume)) : reference;
}
