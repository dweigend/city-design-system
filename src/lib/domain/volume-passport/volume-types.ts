export type VolumeUse =
	'residential' | 'workshop' | 'civic' | 'storage' | 'cistern' | 'utility' | 'vacant' | 'remains';

export type VolumeFoundation = Readonly<{
	kind: 'shallow' | 'pile' | 'basement' | 'root-core' | 'buried-remains';
	bearingStratum: string;
	depthM: number;
}>;

export type VolumeStock = Readonly<{
	source: string;
	material: string;
	volumeM3: number;
	foundation: VolumeFoundation;
	buildPhase: number;
	history: readonly string[];
}>;

export type VolumePassport = Readonly<{
	address: string;
	siteAddress: string;
	cells: readonly string[];
	datum: 'above' | 'below';
	use: VolumeUse;
	vacancy: Readonly<{ vacant: boolean; ticks: number }>;
	damage: number;
	age: Readonly<{ buildPhase: number; ageTicks: number }>;
	owner: Readonly<{ ensembleId: string; ownerId: string }>;
	foundation: VolumeFoundation;
	provenance: Readonly<{ material: string; reclaimedFrom?: string; history: readonly string[] }>;
	volumeM3: number;
	remainingStock?: readonly VolumeStock[];
}>;

export type VolumeTopology = Readonly<{
	faces: readonly VolumeFace[];
	siteCells: readonly string[];
}>;

export type VolumePassportRegister = Readonly<{
	version: 'volume-passports/1';
	volumes: Readonly<Record<string, VolumePassport>>;
	topology?: VolumeTopology;
}>;

export type VolumeFace = Readonly<{
	a: string;
	b: string;
	orientation: 'horizontal' | 'vertical';
}>;
