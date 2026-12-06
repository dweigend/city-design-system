import { readLoopCenter } from '../address-space';
import type { FaceLoops } from './physical-body';

/** Volume in m³ of an outward-wound closed shell. */
export function readPhysicalVolume(faces: FaceLoops) {
	const center = readLoopCenter(faces.flat());
	const tetrahedronFactor = /* Exact arithmetic: oriented tetrahedron volume from its triple product. */ 6;
	return faces.reduce((volume, face) => {
		const [x, y, z] = face[0].map((n, i) => n - center[i]);
		return (
			volume +
			face.slice(1, -1).reduce((area, b, index) => {
				const [u, v, w] = b.map((n, i) => n - center[i]);
				const [p, q, r] = face[index + /* Exact arithmetic: the following fan vertex. */ 2].map(
					(n, i) => n - center[i]
				);
				return (
					area +
					(x * (v * r - w * q) + y * (w * p - u * r) + z * (u * q - v * p)) / tetrahedronFactor
				);
			}, 0)
		);
	}, 0);
}
