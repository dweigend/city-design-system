/** Chapters in reading order, with their canonical routes and titles. */
export const chapters = [
	{
		number: '1',
		slug: '/landscape',
		label: 'Landscape',
		title: 'Landscape and typography',
		lead: 'The book begins in an invented valley, where a river shapes the ground for everything that follows and one typeface labels it.'
	},
	{
		number: '2',
		slug: '/city',
		label: 'City',
		title: 'City',
		lead: 'Valley topography carries the plan grid. The size of the settlement decides its districts and its skyline, and a coarse lattice follows the plan up to that height profile.'
	},
	{
		number: '3',
		slug: '/paths',
		label: 'Paths',
		title: 'Paths and transport',
		lead: 'Dots mark junctions, and the heavier line follows the shortest route. At ground level the path goes around the walled yard. Elevated walkways cut across it, saving distance at the cost of a climb.'
	},
	{
		number: '4',
		slug: '/supply',
		label: 'Supply',
		title: 'Supply',
		lead: 'Water, energy, food and materials circulate within each district through systems you can see in the city.'
	},
	{
		number: '5',
		slug: '/architecture',
		label: 'Architecture',
		title: 'Architecture',
		lead: 'A house is a rule over the cells of its parcel: it fills some, keeps others open, and the court is the space it leaves. A style changes how the cells are filled, not the rule.'
	},
	{
		number: '6',
		slug: '/surfaces',
		label: 'Surfaces',
		title: 'Colors and surfaces',
		lead: 'An architectural model of a library and a board of sample plates show how the city’s workshop materials read at different levels of detail.'
	},
	{
		number: '7',
		slug: '/interface',
		label: 'Interface',
		title: 'Interface',
		lead: 'The game and the bible share one typeface, flat blocks and fine lines, with one action per view.'
	},
	{
		number: '8',
		slug: '/blocks',
		label: 'Blocks',
		title: '3D assets and building blocks',
		lead: 'Placeable objects and the library modules that build them.'
	},
	{
		number: '9',
		slug: '/content',
		label: 'Content',
		title: 'Content',
		lead: 'This chapter explains why the city looks the way it does through stories on sustainability, architecture and imagined futures, with sources for its claims and images from the game engine.'
	},
	{
		number: '9.1',
		slug: '/story',
		label: 'Story',
		title: 'Story line',
		lead: 'Follow the river valley from its early channel to the 2030 sandbox handover.'
	}
] as const;

type Chapter = (typeof chapters)[number];

/** Get the chapter metadata for a canonical route. */
export function chapterAt(slug: Chapter['slug']): Chapter {
	const chapter = chapters.find((entry) => entry.slug === slug);
	if (!chapter) throw new Error('Unknown chapter: ' + slug);
	return chapter;
}
