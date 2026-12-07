import { readShellParts, type ShellGeometry, type SinkSolid } from '../../domain/module-body';
import type { ResolvedSpanSupport } from './span-supports';

/** A shell, the core IDs it was captured from and the legs that carry it to the ground. */
export type ResolvedShell = Readonly<{
	owner: string;
	geometry: ShellGeometry;
	core: readonly string[];
	legs: readonly ResolvedSpanSupport[];
}>;

/** Closed convex material of each plate, coping and collar of one shell, in world metres. */
export function readShellPieceSolids(geometry: ShellGeometry): SinkSolid[] {
	return readShellParts(geometry).map((facesM) => ({ body: geometry.body, facesM }));
}

/** Closed convex material of every shell piece, in world metres. */
export function readShellSolids(shells: readonly ResolvedShell[] | undefined): SinkSolid[] {
	return (shells ?? []).flatMap(({ geometry }) => readShellPieceSolids(geometry));
}

/** Shell pieces and their legs: everything a later body must keep clear of. */
export function readShellMaterials(shells: readonly ResolvedShell[] | undefined): SinkSolid[] {
	return [
		...readShellSolids(shells),
		...(shells ?? []).flatMap(({ legs }) => legs.map(({ material }) => material))
	];
}
