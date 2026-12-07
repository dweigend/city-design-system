import { defaults } from '../../../config/terrain-grid';
import type { Vec2 } from '../../core/geometry';
import { required } from '../../core/invariant';
import type { Random } from '../../core/random';
import { readEdgeIncidence, readFaceUnionBoundary } from '../../core/topology';
import { split, triangle, type Candidate, type Carrier, type Node } from './carrier';
import { relaxQuads } from './quad-relaxation';
import { axes } from './site';

const rings = defaults.townscaperPatchRings;
const rise = Math.sqrt(/* Exact arithmetic: equilateral triangle height factor. */ 3) / 2;

function readTriangles(column: number, row: number, node: (q: number, r: number) => Node) {
	const faces: Candidate[] = [];
	const inside = (q: number, r: number) =>
		Math.max(Math.abs(q - column), Math.abs(r - row), Math.abs(q + r - column - row)) <= rings;
	for (let r = row - rings; r < row + rings; r++) {
		for (let q = column - rings; q < column + rings; q++) {
			for (const half of /* Exact arithmetic: two triangles in each axial rhombus. */ [0, 1]) {
				// The axial patch includes only triangles whose three lattice corners are inside.
				const axial = triangle([q, r, half], (x, y) => [x, y] as const);
				if (axial.every((xy) => inside(...xy))) {
					faces.push({
						id: `triangle/${q},${r}/${half}`,
						corners: axial.map(([x, y]) => node(x, y))
					});
				}
			}
		}
	}
	return faces;
}

function readMixedFaces(triangles: readonly Candidate[], random: Random) {
	const faces = triangles.map(({ id, corners }) => ({ id, vertexIds: corners.map((p) => p.id) }));
	const byId = new Map(faces.map((face) => [face.id, face]));
	const edges = readEdgeIncidence(faces).filter(
		({ faceId, opposite }) => opposite && faceId < opposite.id
	);
	// Shuffle once in incidence order. Each patch has a derived stream independent of the crop.
	for (let i = edges.length - 1; i > 0; i--) {
		const j = random.number({ max: i + 1, integer: true });
		[edges[i], edges[j]] = [edges[j], edges[i]];
	}
	const partners = new Map<string, string>();
	for (const { faceId, opposite } of edges) {
		const { id } = required(opposite, 'shared triangle side');
		if (partners.has(faceId) || partners.has(id)) continue;
		partners.set(faceId, id);
		partners.set(id, faceId);
	}
	const nodes = new Map(triangles.flatMap(({ corners }) => corners.map((p) => [p.id, p] as const)));
	return faces.flatMap((face) => {
		const partner = partners.get(face.id);
		if (!partner) return [...split(face.vertexIds.map((id) => required(nodes.get(id), 'corner')))];
		if (partner < face.id) return [];
		const ring = required(
			readFaceUnionBoundary([face, required(byId.get(partner), 'paired triangle')]),
			'rhombus boundary'
		);
		return [...split(ring.map((id) => required(nodes.get(id), 'corner')))];
	});
}

const patchAddress = (q: number, r: number): Vec2 => {
	// Inverse of the patch-center map (i, j) → rings · (i - j, i + 2j).
	const determinant = /* Exact arithmetic: determinant of the patch-center basis. */ 3 * rings;
	return [(q + q + r) / determinant, (r - q) / determinant];
};

export const townscaper: Carrier = function* (site, outline, bearing, size, random) {
	const spacing = size * defaults.townscaperSpacingRatio;
	const { toLocal, toWorld } = axes(bearing);
	const patchCorners = outline.map(([x, y]) => {
		const [u, v] = toLocal((x - site.origin[0]) / spacing, (y - site.origin[1]) / spacing);
		const r = v / rise;
		return patchAddress(u - r / 2, r);
	});
	const columns = patchCorners.map(([x]) => x);
	const rows = patchCorners.map(([, y]) => y);
	const node = (q: number, r: number): Node => {
		const [x, y] = toWorld((q + r / 2) * spacing, r * rise * spacing);
		return { id: `base/${q},${r}`, xy: [site.origin[0] + x, site.origin[1] + y] };
	};
	// Neighboring hexagons use the same global axial addresses. Their boundary midpoints
	// are identical and fixed in relaxation, so the mesh can grow without moving old cells.
	for (let j = Math.floor(Math.min(...rows)); j <= Math.ceil(Math.max(...rows)); j++) {
		for (let i = Math.floor(Math.min(...columns)); i <= Math.ceil(Math.max(...columns)); i++) {
			const triangles = readTriangles((i - j) * rings, (i + 2 * j) * rings, node);
			const quads = readMixedFaces(triangles, random.derive(`townscaper/${i},${j}`));
			yield* relaxQuads(quads);
		}
	}
};
