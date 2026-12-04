export const chapterRoutes = [
	['/', 0],
	['/landscape', 1],
	['/city', 1],
	['/paths', 1],
	['/paths/schematic', 1],
	['/paths/valley', 1],
	['/supply', 1],
	['/supply/reuse', 1],
	['/architecture', 1],
	['/architecture?sheet=town', 1],
	['/architecture/structure', 1],
	['/architecture/dock-study', 1],
	['/surfaces', 1],
	['/interface', 0],
	['/interface/live', 1],
	['/blocks', 1],
	['/content', 0],
	['/story', 1],
	['/sandbox', 1],
	['/town', 1]
] as const;

// These studies have stages but use a different shell from the chapter journeys.
export const studyStageRoutes = ['/architecture/modules', '/interface/motion', '/paths/entrances'];
