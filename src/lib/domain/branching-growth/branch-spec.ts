export const branchArchetypes = ['tree', 'shrub', 'ground-cover', 'climber'] as const;

export type BranchSpec = Readonly<{
	id: string;
	archetype: (typeof branchArchetypes)[number];
	size: number;
	generations?: number;
}>;
