export type DressLoadParameters =
	| Readonly<{ kind: 'area'; areaM2: number; densityKNPerM2: number }>
	| Readonly<{ kind: 'volume'; volumeM3: number; densityKNPerM3: number }>
	| Readonly<{ kind: 'point'; forceKN: number }>;

export type DressLoadItem = Readonly<{
	id: string;
	host: string;
	load?: DressLoadParameters;
	skipped?: boolean;
}>;

export type DressDeadLoad = Readonly<{ id: string; host: string; forceKN: number }>;

function readForce(
	force: number,
	factor: number = /* Exact arithmetic: preserve a direct force. */ 1
): number {
	if (!Number.isFinite(force) || force < 0 || !Number.isFinite(factor) || factor < 0)
		throw new RangeError('Dress load parameters must be finite and nonnegative');
	const forceKN = force * factor;
	if (!Number.isFinite(forceKN)) throw new RangeError('Dress load must be finite');
	return forceKN;
}

function readItemForce({ load, skipped }: DressLoadItem): number {
	if (!load || skipped) return 0;
	switch (load.kind) {
		case 'area':
			return readForce(load.areaM2, load.densityKNPerM2);
		case 'volume':
			return readForce(load.volumeM3, load.densityKNPerM3);
		case 'point':
			return readForce(load.forceKN);
	}
}

export function readDressDeadLoads(items: readonly DressLoadItem[]): DressDeadLoad[] {
	return items.map((item) => ({ id: item.id, host: item.host, forceKN: readItemForce(item) }));
}
