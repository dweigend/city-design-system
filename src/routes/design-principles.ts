/**
 * Design principles register: the one place where a design rule of the city is written down.
 * Each entry belongs to one bible page and states the rule and the reason behind it.
 * Pages render their block from here; a brief cites entries by id. An id is never reused or
 * renumbered: a changed rule keeps its id, a dropped rule leaves a gap.
 */

/** Bible page that owns a principle. */
export type PrinciplePage =
	'city' | 'forms' | 'grid' | 'growth' | 'color' | 'material' | 'interface' | 'library';

/** Routes a principle may point to as its live demo. */
type DemoRoute =
	| '/architecture'
	| '/architecture/modules'
	| '/architecture/structure'
	| '/city'
	| '/interface'
	| '/landscape'
	| '/paths'
	| '/sandbox'
	| '/surfaces';

export type DesignPrinciple = {
	/** Stable id: page prefix (CITY, FORM, GRID, GROW, COLOR, MAT, UI, LIB), hyphen, number. */
	id: string;
	page: PrinciplePage;
	/** Short name of the rule. */
	title: string;
	/** The approved wording of the rule. */
	rule: string;
	/** Why the rule exists and how to read it. */
	reason: string;
	/** Day of the author decision the rule goes back to, ISO 8601. */
	decided: string;
	/** Where the rule can be seen at work: route, optional section anchor, link text. */
	demo?: { route: DemoRoute; anchor?: string; label: string };
};

const city: DesignPrinciple[] = [
	{
		id: 'CITY-1',
		page: 'city',
		title: 'Avant-garde stance',
		rule: 'Every element carries an artistic claim between art, illustration, architectural drawing and built utopia, deliberately unlike a typical city builder.',
		reason:
			'The city is a living collage. Influences are Memphis, Bauhaus, brutalism, Archigram, Superstudio, Ant Farm, Buckminster Fuller and the Centre Pompidou; unbuilt, visionary forms are wanted.',
		decided: '2026-11-11'
	},
	{
		id: 'CITY-2',
		page: 'city',
		title: 'No roads',
		rule: 'The city has no roads: people move on foot, by rail, by capsule and on elevated walkways.',
		reason:
			'Movement is public infrastructure. The hierarchy is promenade, main lane, lane, stair lane and square. A brief never says "street", because the word alone makes roads appear.',
		decided: '2026-11-11',
		demo: { route: '/paths', label: 'Follow the walkways and transit line' }
	},
	{
		id: 'CITY-3',
		page: 'city',
		title: 'Build on the stock',
		rule: 'The city starts with existing buildings and retains them through ordinary growth as it converts, extends and densifies them.',
		reason:
			'The sandbox opens with a seeded town, and a stock house can gain storeys on its existing lot. Deliberate path placement follows CITY-4.',
		decided: '2026-11-21',
		demo: { route: '/sandbox', label: 'Work with the existing town' }
	},
	{
		id: 'CITY-4',
		page: 'city',
		title: 'Grid-led paths and deliberate cuts',
		rule: 'Routes share one movement graph, land lanes follow grid edges, and a crossing may span straight between its plan-grid bank nodes, over the water as a bridge or under it as a tunnel, when its addressed edge chain falls short of the straightness threshold.',
		reason:
			'The pedestrian plan reserves width for shore promenades, main lanes, local lanes and stairs, with public squares at block scale. Typed ports connect walkways, stairs, ramps and rails. A deliberate path can open a passage or gate through occupied space or remove a small building.',
		decided: '2026-12-04',
		demo: { route: '/city', label: 'Follow lanes and bridge landings in Parcels' }
	},
	{
		id: 'CITY-5',
		page: 'city',
		title: 'Paths are thin ribbons',
		rule: 'A path is one thin ribbon with continuous curvature on slender round columns: no pads, no stair stubs, no chunky girders.',
		reason:
			'Junctions are softly filleted, ramps long and gentle, railings hairlines only where the deck is exposed, landings soft on rounded lawn plateaus. Every linear system is a centerline with a swept profile, not stitched parts. This target governs form, paths, ground and light; it never sets the palette.',
		decided: '2026-11-20'
	},
	{
		id: 'CITY-6',
		page: 'city',
		title: 'No clump, no checkerboard',
		rule: 'The city forms several centers, varied architecture and one coherent picture: no clump, no checkerboard.',
		reason:
			'In plan no straight line runs across three blocks. Chains of houses form on the slope, another structure on the plain, and at least one satellite hangs on an overland line. Neighborhood rules work on three levels (cell, quarter, city) and are written as measurable local objectives such as proportion and short paths.',
		decided: '2026-11-19'
	},
	{
		id: 'CITY-7',
		page: 'city',
		title: 'Structure orders space',
		rule: 'The structural frame is a design element: it structures the city, sets boundaries and encloses spaces, also between houses.',
		reason:
			'Where the frame stands and how strongly it is drawn is a design decision in every place. There is no global style switch.',
		decided: '2026-11-19',
		demo: { route: '/architecture/structure', label: 'Read the frame of a town quarter' }
	},
	{
		id: 'CITY-8',
		page: 'city',
		title: 'Looks built, not computed',
		rule: 'A structure must look built; it does not have to be statically correct.',
		reason:
			'This is a game. Only what the picture shows is checked: nothing floats, the frame sits on joints, and stroke width is diameter is force. No real load or buildability calculation.',
		decided: '2026-11-19'
	},
	{
		id: 'CITY-9',
		page: 'city',
		title: 'The city moves',
		rule: 'Within ten seconds three kinds of motion are visible: something waves, something flows along a path, something works.',
		reason:
			'Neighbors never move in step. The city is an ecosystem with a time axis, realized as design rules and not as a simulation. At least one sculpture stands as a landmark outside the center.',
		decided: '2026-11-19'
	},
	{
		id: 'CITY-10',
		page: 'city',
		title: 'Sponge city is visible',
		rule: 'The sponge city shows as built elements in the picture, not as a hidden value.',
		reason:
			'Rain, storage and green are part of the cityscape. The elements come from the inventory of the reference images.',
		decided: '2026-11-19'
	},
	{
		id: 'CITY-11',
		page: 'city',
		title: 'An invented valley',
		rule: 'Every city grows in a generated valley whose ground shapes the hills, routes runoff into tributaries and sets lake levels at the lowest outlets.',
		reason:
			'Real cities such as Cologne serve only as test cases for measurement. The same principles take a settlement from its first houses to a metropolis, so every seed tells its own history. Water stays level in a lake and falls along its outlet. Discharge widens the river from around 30 m in the headwaters to 100–150 m in lowland valleys at standard runoff.',
		decided: '2026-11-23'
	},
	{
		id: 'CITY-12',
		page: 'city',
		title: 'A skyline is a landscape',
		rule: 'Within a small parcel budget, the chapter shows how growth order shapes the cityscape into a ridge with stepped flanks rising from one- and two-storey buildings to peaks over 100 storeys.',
		reason:
			'District height is set in storeys. Shared edges step down from the ridge within a fraction of the peak. Shared storey planes carry the chapter lattice, with corners and body-centered hubs seated on sampled ground. The saved valley settlement recipe keeps the area thresholds for houses, blocks and towers.',
		decided: '2026-11-23'
	},
	{
		id: 'CITY-13',
		page: 'city',
		title: 'Lobed growth on dry ground',
		rule: 'The plan grid continues over rivers, tributaries and lakes, with buildings on dry cells and growth reaching the other bank through candidate crossings that favor shorter spans.',
		reason:
			'Main lanes start at crossing heads and follow dry plan edges, so the arms of the footprint follow the same bends. Large isolated areas can support satellites. A wet cell center reserves the whole cell for water. A dry center can keep the buildable part of its cell up to the bank setback. Denser districts take the most accessible ground first.',
		decided: '2026-11-23',
		demo: { route: '/city', label: 'Grow a city across the valley' }
	},
	{
		id: 'CITY-14',
		page: 'city',
		title: 'Taper only from afar',
		rule: 'The city envelope retreats above its lower neighbours or overhangs them as one continuous deformation that appears only where zooming out hides member detail and is zero at quarter zoom.',
		reason:
			'Up close the lattice shows true, upright columns; from afar, where members can no longer be read anyway, the taper gives the skyline its gesture. It waits for both the fading of members and a frame wider than the quarter, so a narrow screen never shows it at quarter zoom. Corner retreat scales with vertical rise above the lowest neighbour and is capped so no column folds over. One signed Taper value runs from 1 (retreat) through 0 to −1 (overhang) and applies to every lattice model.',
		decided: '2026-11-23',
		demo: { route: '/city', label: 'Zoom out with Taper' }
	},
	{
		id: 'CITY-15',
		page: 'city',
		title: 'Holdings persist through growth',
		rule: 'A holding reserves its planned ground and entrance from the start, while the occupied volume can change with the current district.',
		reason:
			'A future large holding can begin with a small volume and open ground. Densification preserves the address, boundary and access of the holding.',
		decided: '2026-11-23',
		demo: { route: '/city', label: 'Read the skyline with Parcels in focus' }
	},
	{
		id: 'CITY-16',
		page: 'city',
		title: 'Larger units share a block outline',
		rule: 'Neighboring cells can form one holding with an outline on plan edges and the lane on their shared seam removed before either cell appears.',
		reason:
			'A square, park, hall or larger court block can break the rhythm of small holdings. The underlying coarse cell and bay addresses survive.',
		decided: '2026-11-23',
		demo: { route: '/city', label: 'Find a merged holding in Parcels' }
	},
	{
		id: 'CITY-17',
		page: 'city',
		title: 'Elevated spans land on occupied buildings',
		rule: 'A building span joins two clear openings on occupied faces, with people entering through reachable stairs and landings and water and energy using directed terminals and risers.',
		reason:
			'Both owners must support the span. Commit the openings together after checking the swept section. Surveyed rail and ground crossings use their own bearings and approaches.',
		decided: '2026-12-02',
		demo: { route: '/city', label: 'Review occupied building connections' }
	}
];

const forms: DesignPrinciple[] = [
	{
		id: 'FORM-1',
		page: 'forms',
		title: 'Solid and void',
		rule: 'The bodies of placed modules and the spaces left open between them give a building its form.',
		reason:
			'Module bodies form the mass while open regions form courts, passages and openings. A house with a boundary tagged for shared court access opens along that boundary and shares the public court. Each small town house sets one eaves height for its frontage within the permitted storey count. A large merged parcel takes one building whose roof is the main figure.',
		decided: '2026-12-04',
		demo: { route: '/architecture/modules', label: 'Place module bodies on two parcels' }
	},
	{
		id: 'FORM-2',
		page: 'forms',
		title: 'Calm whole, interesting geometry',
		rule: 'The whole picture of a block, a street front or a town is calm, geometrically interesting and homogeneous: interest comes from the geometry of the bodies and their composition, variety lives in the row and the massing, never in surface detail or many kinds per house.',
		reason:
			'Forms stay large and sculptural, and small parcels may take calmer houses. White rounded houses with window bands and cornices read as tame 1930s modernism and were rejected; a busy surface or a house of many parts reads as noise at block scale. Every picture is judged first at block and town scale, then at the single house.',
		decided: '2026-11-24',
		demo: { route: '/architecture', label: 'Style variants side by side' }
	},
	{
		id: 'FORM-3',
		page: 'forms',
		title: 'References guide the finish',
		rule: 'Once the grid and occupied volume set the building form, house references guide its surfaces, texture, transparency, grilles, scaffolds, light and details.',
		reason:
			'A reference can suggest how a membrane wraps a volume or how a frame filters light. The same occupied and open spaces can support several treatments.',
		decided: '2026-11-21',
		demo: { route: '/surfaces', label: 'Compare surface treatments' }
	},
	{
		id: 'FORM-4',
		page: 'forms',
		title: 'Ensembles, not rows',
		rule: 'New houses snap together into ensembles of one to three connected masses with bridges between them, never into rows of blocks.',
		reason:
			'Architecture connects horizontally and vertically into coherent volumes. Fragmentation into many small parts is the fault to avoid; the big picture comes before detail.',
		decided: '2026-11-19',
		demo: { route: '/city', label: 'Compare lattices on the same city plan' }
	},
	{
		id: 'FORM-5',
		page: 'forms',
		title: 'Everything is joined',
		rule: 'Every built joint has a visible connector that the designer can place directly or accept from a contact suggestion, and slim load-bearing or connecting parts such as stilts, piers, bridges, stairs and tubes close gaps only between real ports.',
		reason:
			'Parts that only lie next to or on top of each other look placed, not built. A connector binds two ports, so it can join bodies that touch or bridge a gap between them, and the suggestions from contact can be switched off. A slim part that ends in mid-air or on a face without a port is a fault; supports follow the connection types and load paths of FORM-13 and FORM-14. Connectors take the color of the flow that runs through them; the in-between is as important as the elements.',
		decided: '2026-12-05',
		demo: { route: '/architecture/modules', label: 'Join two module ports' }
	},
	{
		id: 'FORM-6',
		page: 'forms',
		title: 'Stroke width is force',
		rule: 'The main structure is drawn strong along edges, boundaries and the rims of spaces, secondary members as hairlines; thicker members visibly carry more.',
		reason:
			'The structural family must be readable in the bare frame, not as a primitive in a rectangular bay. Leaving a member out is a deliberate rule too.',
		decided: '2026-11-19',
		demo: { route: '/architecture/structure', label: 'Structural systems' }
	},
	{
		id: 'FORM-7',
		page: 'forms',
		title: 'A ladder is never structure',
		rule: 'A ladder is a guest of the frame and never carries it.',
		reason:
			'Plinths and founded frame nodes reach the terrain themselves. A ladder that stands in for a column lies about the load path.',
		decided: '2026-11-20'
	},
	{
		id: 'FORM-8',
		page: 'forms',
		title: 'Nestled into the land',
		rule: 'Architecture takes root in the landscape: every body has a foundation whose load path continues below the terrain into a bearing layer. Cores, piers and frames that visibly carry load may lift a body; thin legs under a closed body — trays on stilts — stay excluded.',
		reason:
			'A raised building still reads as anchored when its visible supports carry the load into the ground.',
		decided: '2026-12-04'
	},
	{
		id: 'FORM-9',
		page: 'forms',
		title: 'The same house rule across cells',
		rule: 'The same module placement rules use addressed volumes and ports across every plan grid and spatial lattice.',
		reason:
			'A plan grid with its storeys or a 3D lattice yields addressed cells with bounding faces, and module bodies, ports and connectors read only those. Corner grids use quads, town frontage strips keep the convex polygons produced along the parcel boundary (GRID-1), and box or antiprism lattices shape the cells above them.',
		decided: '2026-12-04',
		demo: {
			route: '/architecture/modules',
			label: 'Switch plan grid and lattice under the same modules'
		}
	},
	{
		id: 'FORM-10',
		page: 'forms',
		title: 'Construction phases',
		rule: 'New construction follows Memphis, then Archigram and Fuller, then organic structures, while earlier buildings remain visible as stock.',
		reason:
			'The phases change chiefly the surfaces and colors of the same house grammar. An early building becomes recognizable stock when the next phase builds around it.',
		decided: '2026-11-21',
		demo: { route: '/architecture', label: 'Compare the styles of one house rule' }
	},
	{
		id: 'FORM-11',
		page: 'forms',
		title: 'People are scale figures',
		rule: 'People are tiny, simple, stylized scale figures: neutral silhouette, no faces, no color clutter.',
		reason:
			'Assets drift away from the design language when they are built from a prompt alone. Every asset group is built from a named reference image.',
		decided: '2026-11-19'
	},
	{
		id: 'FORM-12',
		page: 'forms',
		title: 'One module, many cells',
		rule: 'One module can occupy several connected spatial units across storeys and parcel boundaries wherever ownership and access permit.',
		reason:
			'A bay or parent unit groups related units, and a shared module ID joins occupied units into one body. Every unit records all the parcels it touches so the building rights of each parcel apply.',
		decided: '2026-12-04',
		demo: { route: '/architecture/modules', label: 'Span one body across two parcels' }
	},
	{
		id: 'FORM-13',
		page: 'forms',
		title: 'Joints and load paths are systems',
		rule: 'Connection types define how ports meet, and structural systems define how module loads reach the ground.',
		reason:
			'A collar or a gangway is a registered type that checks whether two ports fit and declares whether it carries load or only passage. A frame or a stack lays out the bearings for the same modules, so one placement can be read under either system and a body without a bearing shows at once.',
		decided: '2026-12-04',
		demo: { route: '/architecture/modules', label: 'Compare frame and stack on the same modules' }
	},
	{
		id: 'FORM-14',
		page: 'forms',
		title: 'Every building has a foundation',
		rule: 'Every building has a foundation, including buildings already in the city’s stock.',
		reason: 'The foundation carries the building’s load into the ground (FORM-8).',
		decided: '2026-12-04'
	},
	{
		id: 'FORM-15',
		page: 'forms',
		title: 'Bodies meet by insertion',
		rule: 'A body enters another only through an explicit insertion insert(guest, host, depth, face, {clearanceM, mode}), which either sinks the guest into a pocket of the host (sink) or cuts an opening through the host wall or shell (pierce).',
		reason:
			'Two bodies that overlap without a declared insertion read as a modelling error, so interpenetration is always a decision. The host names the face, the guest the depth, and a clearance keeps the joint readable. A sunk guest sits in its pocket; a piercing guest shows on both sides of the wall it passes through.',
		decided: '2026-12-05'
	},
	{
		id: 'FORM-16',
		page: 'forms',
		title: 'A shell is its own body',
		rule: 'An outer shell is its own body in its own local frame (GRID-10), derived only from the bounds of the core it wraps, and other bodies pass through it only by insertion (FORM-15).',
		reason:
			'Built from the core bounds alone, the shell can turn, step or chamfer without reshaping the rooms inside, and the gap between shell and core stays even. A bridge, tube or canopy that leaves the core opens the shell visibly instead of vanishing into it.',
		decided: '2026-12-05'
	}
];

const grid: DesignPrinciple[] = [
	{
		id: 'GRID-1',
		page: 'grid',
		title: 'Corner quads and frontage strips',
		rule: 'Corner grids divide polygons into quads through their centers and edge midpoints, while town parcels use convex cells in strips across the frontage and rows into the depth.',
		reason:
			'For a corner grid, each triangle of a concave parcel gives three quads. Frontage strip cells may be triangles, quads or polygons with more sides as the parcel boundary requires. Narrow cuts are combined where the boundary allows, and cells below the minimum strip width stay open.',
		decided: '2026-11-24',
		demo: { route: '/architecture', label: 'Compare corner quads and town frontage strips' }
	},
	{
		id: 'GRID-2',
		page: 'grid',
		title: 'Terrain and the 3D envelope',
		rule: 'The contour-led ground grid and its 3D cells bound building volume, morphing, overhangs and ordinary access, with individual connections allowed to leave the grid as exceptions.',
		reason:
			'Near water the plan bends toward the setback while preserving grid adjacency. The city lattice gives the plan a 3D envelope, with closed solids over its cells. Buildings can occupy part of a cell and direct bridge spans can connect bank nodes.',
		decided: '2026-11-21',
		demo: { route: '/city', label: 'Read the city lattice above the terrain' }
	},
	{
		id: 'GRID-3',
		page: 'grid',
		title: 'Terrain changes by building',
		rule: 'Terrain changes only through a deliberate, visible structure (harbor basin, cut, terrace, dam), and the grid is derived anew around it.',
		reason:
			'The grid is a function of terrain and seed and is never stored. Painted things hang on stable anchors, and cells that disappear do so visibly: their parts go back to the material store.',
		decided: '2026-11-18'
	},
	{
		id: 'GRID-4',
		page: 'grid',
		title: 'Odd cells extend the core',
		rule: 'Cells with three to five corners are allowed only as an extension of the universal grid core, never as parallel code.',
		reason:
			'The path of the bible is used first and then extended on purpose. The house brush stays with quads.',
		decided: '2026-11-18',
		demo: { route: '/architecture', label: 'Try the house rule on different parcel shapes' }
	},
	{
		id: 'GRID-5',
		page: 'grid',
		title: 'Never fall back to squares',
		rule: 'Everything works on every grid, from the checkerboard to the free organic plan.',
		reason:
			'The data model is a deterministic graph with local rules; rendering is only a projection. A feature that works on squares alone is not finished.',
		decided: '2026-11-11',
		demo: { route: '/city', label: 'Compare the city on different plan grids' }
	},
	{
		id: 'GRID-6',
		page: 'grid',
		title: 'Seeded city volume',
		rule: 'Terrain produces a seed-regenerable city plan, a 3D spatial grid above it, and subgrids with simple surface bodies extendable by the growth rules.',
		reason:
			'The city chapter shows a seeded plan and the lattice above it. The parcel and house rules share the cells and their addresses as the plan grows.',
		decided: '2026-11-21',
		demo: { route: '/city', label: 'Grow the city lattice from the same seed' }
	},
	{
		id: 'GRID-7',
		page: 'grid',
		title: 'Every cell is a slot',
		rule: 'Each cell of the 3D grid is a slot with an address, an owner and ports that stays free or holds one fill, and the body in it may fill only part of the cell or reach into a neighbouring cell only through an explicit insertion (FORM-15).',
		reason:
			'The cell says where something may stand and who owns it, not what it looks like. A body may take a share of the cell, set back from its faces or shift inside it, while address and ownership stay with the cell. A separate subdivision operation can create finer units within a cell. Connections cross free units between the bodies they join. Thin structural frames and outer shells act as hosts beside occupied units.',
		decided: '2026-12-05',
		demo: { route: '/architecture/modules', label: 'Grow one module over several cells' }
	},
	{
		id: 'GRID-8',
		page: 'grid',
		title: 'The grid is a reference, not a part',
		rule: 'The grid provides internal addresses and spatial limits and appears on request as a construction guide; without the guide, one faint outline shows how high its address space reaches.',
		reason:
			'Modules, connectors and structures take their positions from the grid but never draw it as their own frame. The guide is off by default and shows faint lines when switched on. The storey setting changes only the height of the address space, so its top would stay invisible until a body reaches it; four posts and a top ring above the plinth show that limit without drawing a single cell.',
		decided: '2026-12-05',
		demo: { route: '/architecture/modules', label: 'Switch on the grid guide' }
	},
	{
		id: 'GRID-9',
		page: 'grid',
		title: 'The grid continues below ground',
		rule: 'The 3D address grid continues 50 m below the terrain on the same plan cells and level planes.',
		reason: 'The same address space ties a building to the ground beneath it.',
		decided: '2026-12-04'
	},
	{
		id: 'GRID-10',
		page: 'grid',
		title: 'Each volume keeps its own frame',
		rule: 'A volume or storey may turn and shift its own local frame around a pivot, its grid, bays and ports apply in that frame, and supports and bridges between frames resolve in world space.',
		reason:
			'A twisted storey or a turned wing still reads as one building when each part keeps a clean grid of its own. Bays and openings stay square to their volume. A column or bridge that joins two frames is computed in world space, so its load path reaches the ground and both ends meet real ports.',
		decided: '2026-12-05'
	}
];

const growth: DesignPrinciple[] = [
	{
		id: 'GROW-1',
		page: 'growth',
		title: 'Evolution instead of plan',
		rule: 'The city grows through events over time, never from a master plan.',
		reason:
			'Drivers change (politics, climate, floods, migration), people adapt, and architecture reflects it: conversion, densification, extension, vacancy, and demolition only through a deliberate intervention (CITY-4) or a visible terrain change (GRID-3). The same event principle drives past epochs and the future, at every scale.',
		decided: '2026-11-12',
		demo: { route: '/city', label: 'Grow the plan along the movement network' }
	},
	{
		id: 'GROW-2',
		page: 'growth',
		title: 'What is built stays',
		rule: 'In ordinary time steps every built unit stays in the city: it is used, renovated, merged with its neighbours or buried as a dated layer under what follows, and new work connects to it.',
		reason: 'Demolition without remains requires a deliberate intervention (CITY-4, GRID-3).',
		decided: '2026-12-04',
		demo: { route: '/city', label: 'Grow the city and follow its parcels' }
	},
	{
		id: 'GROW-3',
		page: 'growth',
		title: 'Age is a state',
		rule: 'New and stock are states on one time axis, not two classes.',
		reason:
			'The build year sits on the smallest part: module, storey, extension or infrastructure segment. A time step never turns every new house into stock at once.',
		decided: '2026-11-18'
	},
	{
		id: 'GROW-4',
		page: 'growth',
		title: 'A small town to start',
		rule: 'A game opens on a small seeded stock town that can be grayed out.',
		reason:
			'The player is architect and planner on one large canvas. The story line plays the time-lapse before it, from the first settlement in the valley to the game start in 2030.',
		decided: '2026-11-21'
	},
	{
		id: 'GROW-6',
		page: 'growth',
		title: 'Cultural layers from the start',
		rule: 'From the start, the city contains cultural layers of dated, buried built stock.',
		reason: 'The ground already holds part of the city’s history when play begins.',
		decided: '2026-12-04'
	},
	{
		id: 'GROW-7',
		page: 'growth',
		title: 'A passport for every built unit',
		rule: 'Every built unit carries a passport with its use, wear, age, material and layer, keyed by its address above and below ground.',
		reason: 'The address keeps a unit’s history readable after it changes use or is buried.',
		decided: '2026-12-04'
	},
	{
		id: 'GROW-8',
		page: 'growth',
		title: 'Renewal follows volumes',
		rule: 'Renewal follows volumes: vacant or ruined units that share a face form one body across storeys, buildings and parcels wherever ownership and access permit.',
		reason: 'A connected space can take a new use across old boundaries.',
		decided: '2026-12-04'
	},
	{
		id: 'GROW-9',
		page: 'growth',
		title: 'One branching grammar for vegetation',
		rule: 'Trees, shrubs and their roots grow from one branching grammar above and below ground.',
		reason: 'A plant’s crown and roots belong to one growth model.',
		decided: '2026-12-04'
	}
];

const color: DesignPrinciple[] = [
	{
		id: 'COLOR-1',
		page: 'color',
		title: 'One palette',
		rule: 'One palette serves web, world, HUD and diagrams as seven hue families (rose, coral, amber, lemon, leaf, sky, cobalt) and one warm neutral on one ladder of fixed lightness steps, where a role points at a step, the dark theme at another step, and a flow is a role mapped onto its tokens, never a color of its own.',
		reason:
			'Depth comes from material, not from extra hues. One ladder keeps light and dark in step without hand-tuned twins; violet left the palette, so analysis bands use rose and the body of living uses cobalt.',
		decided: '2026-12-03',
		demo: { route: '/interface', label: 'Compare the functional colors' }
	},
	{
		id: 'COLOR-2',
		page: 'color',
		title: 'Five flows',
		rule: 'Five flows carry color: people, water, energy, food and material.',
		reason:
			'Circularity is not a flow, because every flow runs in a loop. Recovered material belongs to the material flow, and blueprint is the accent for what is planned.',
		decided: '2026-11-12',
		demo: { route: '/interface', label: 'See the flow colors in the palette' }
	},
	{
		id: 'COLOR-3',
		page: 'color',
		title: 'Pink is for paths',
		rule: 'Pink belongs to paths and people: walkways, stairs and bridges carry it, houses never do.',
		reason:
			'Paths stay opaque pink in every view. The accent of living maps to the soft cobalt of living instead. The city plan shows pedestrian reservations and selected crossings in the path hue, whether a crossing follows plan edges or spans straight between bank nodes.',
		decided: '2026-11-23'
	},
	{
		id: 'COLOR-4',
		page: 'color',
		title: 'Memphis colors',
		rule: 'Color is bold and poppy: strong use colors and patterns sit on whole bodies and on functional parts.',
		reason:
			'A calm reference for form or light is never read as a palette order; steering houses toward white or muted tones was a mistake and was reverted. The palette stays curated: no realism, no toy clutter.',
		decided: '2026-11-20'
	},
	{
		id: 'COLOR-5',
		page: 'color',
		title: 'Stock as a mix of volume and drawing',
		rule: 'Existing stock carries no use color and mixes two drawings: most bodies are plain light see-through volumes, about one in six a pencil drawing, while only the new and the focused flow carry color.',
		reason:
			'The mix reduces detail and still keeps the city lively. Which body is drawn is a seeded draw per plot, so it never changes with the focus or the zoom. Every stock body has crisp hairline graphite edges, the roof ring strongest, wall corners and the ground line lighter, and edges behind a body faint but present; its roof is nearly white and its walls show a lit and a shaded value, and what stands behind stays visible through it, subdued. A muted phase tint and a pencil line read almost alike, so a building may show either; its construction phase (FORM-10) stays legible through form and drawn detail, not through color.',
		decided: '2026-11-23'
	},
	{
		id: 'COLOR-6',
		page: 'color',
		title: 'One focus for everything',
		rule: 'Every subsystem offers the same display levels (full, silhouette, transparent, pencil, hidden), so one focus view switches the whole city.',
		reason:
			'Focus is a design requirement: the system strips detail so that the player sees one thing. The city need not be drawn completely: out of focus a house may be simplified, greyed out or shown only as a box. One focus choice sets the level of every subsystem from one table; switching it rebuilds no geometry, and a new subsystem joins as a row of that table. The plan grid, its water cells and the selected crossings are rows too, so the Plan step is the Plan focus and no second mechanism. Choices are named for what they show today: the district kinds are districts until houses join as their own row. Full shows more than the stock: the subject keeps its saturated colour well apart from the pale water, with light roofs, dark hairline edges, level lines and cell joints.',
		decided: '2026-11-23',
		demo: { route: '/city', label: 'Focus selector' }
	},
	{
		id: 'COLOR-7',
		page: 'color',
		title: 'Analytical colour',
		rule: 'Analysis views use a labelled scale whose colours remain distinct from the surrounding layers.',
		reason:
			'Force has its own analysis view. The city height view uses an opaque warm scale from 0 to 120 storeys, distinct from the blue river and lake surfaces in both themes, so the same column height reads alike in every settlement.',
		decided: '2026-11-13'
	},
	{
		id: 'COLOR-8',
		page: 'color',
		title: 'Transparency mode shows infrastructure',
		rule: 'A transparency mode turns every house into a strongly stylized, gray or black-and-white, see-through body, so pipes, cables, paths and flows stand out in color.',
		reason:
			'Infrastructure is hidden in the normal view, so the city may wear a freer color world there, always from one curated, stylized palette. Use colors carry their meaning on the infrastructure that the transparency mode reveals.',
		decided: '2026-11-21'
	},
	{
		id: 'COLOR-9',
		page: 'color',
		title: 'Model above, drawing below',
		rule: 'Above the terrain the city is a model, and below it a line drawing seen through the ground.',
		reason: 'The change in representation lets the terrain read as the boundary.',
		decided: '2026-12-04'
	},
	{
		id: 'COLOR-10',
		page: 'color',
		title: 'Two faces and one depth scale',
		rule: 'The default subsurface view is a block section with two vertical cut faces and a linear depth scale in metres.',
		reason: 'Equal distances on the scale show equal changes in depth.',
		decided: '2026-12-04'
	}
];

const material: DesignPrinciple[] = [
	{
		id: 'MAT-1',
		page: 'material',
		title: 'Objects carry no color',
		rule: 'A 3D object carries no color: it emits role slots such as ground, accent, frame, hardware, glazing, cloth, bank and path.',
		reason:
			'The engine assigns the palette when the object is built, from use, ensemble and theme. Geometry contains no hex value, no rgb value and no pigment name.',
		decided: '2026-11-19'
	},
	{
		id: 'MAT-2',
		page: 'material',
		title: 'Light makes the form',
		rule: 'Bodies read by the value differences of their faces under soft studio light with one soft shadow on the ground; relief belongs to the body (steps, recesses, rims), never to the surface. River forecasts use continuous relief with fine contour lines on light, warm matte ground and a gently embedded channel.',
		reason:
			'Cast shade and halftone relief on every brick fought the homogeneous model look. A face is one tone per light direction; depth comes from the form. Fine contours make the grade and the river’s migration legible.',
		decided: '2026-12-06',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-3',
		page: 'material',
		title: 'Model, not building',
		rule: 'A house looks like a physical architectural model built from the materials of the model workshop: painted board with a matte lacquer, cork, card and grey board, perforated sheet, translucent acrylic and striped laminate, never brick courses, battens, corrugated sheet or setts as realistic imitation.',
		reason:
			'The realistic clinker, timber and metal plates were rejected as far too realistic. Model materials keep the city stylised, graphic and cheap to draw.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-4',
		page: 'material',
		title: 'Guiding style',
		rule: 'The new is a graphic architectural rendering with fine dark outlines, and the structure is the darkest line.',
		reason:
			'A tidy, uncluttered look takes priority. Signal, room tone, camera and density form a spectrum by zoom, task and mode; they follow one inner logic with invariants that are never broken, not blanket rules.',
		decided: '2026-11-13'
	},
	{
		id: 'MAT-5',
		page: 'material',
		title: 'Simplification by distance',
		rule: 'Distance may only lower the detail a house is granted, never raise it above its plain default: far is a plain matte body with its roof tone and only a large graphic pattern, mid adds openings and rims, near adds patterns, grain, joints and accents, and the steps are data that switch without popping the silhouette.',
		reason:
			'Deliberate simplification is a design goal, not only a saving. The light level for phones uses the same steps; they are parameters, never a second code path.',
		decided: '2026-11-24'
	},
	{
		id: 'MAT-6',
		page: 'material',
		title: 'Depth in the line drawing',
		rule: 'Lines hidden behind a nearer surface and distant lines are lighter and thinner than near ones, secondary members are lighter than primary ones, and the stepped silhouette is the strongest line of a structure.',
		reason:
			'A dense lattice drawn with one line weight turns into black scribble. Emphasize guides every ten storeys in a tall lattice. At a distance the guides and uprights remain readable as the individual floors and braces fade. A translucent body in front subdues the subject behind it.',
		decided: '2026-11-23',
		demo: { route: '/city', label: 'Lattice focus' }
	},
	{
		id: 'MAT-7',
		page: 'material',
		title: 'One body, one material, one tone',
		rule: 'Every volume is homogeneous, a single flat colour or a single material over the whole body, with no course lines, joints or tone variation across a face.',
		reason:
			'Calm variety across a row of houses comes from which body gets which material, not from surface detail.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-8',
		page: 'material',
		title: 'Fine and even, or graphic',
		rule: 'Texture is either fine and even (cork grain, card fibre: small, low in contrast, without direction or seams) or a flat, regular, high-contrast graphic pattern (black and white stripes, a dot perforation, a grid of light dots), nothing in between.',
		reason:
			'Naturalistic relief sits between the two and reads as imitation; the model workshop knows only the even sheet and the printed pattern.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-9',
		page: 'material',
		title: 'A pattern wraps its body',
		rule: 'A pattern covers a whole body or a whole face and runs on over its edges, as stripes run over roof and wall as one sheet, and it is never used as small decoration.',
		reason:
			'A pattern that restarts on every face reads as wallpaper. Patterns are laid in the coordinates of the whole body and fitted to whole periods, so every body edge is a period boundary.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-10',
		page: 'material',
		title: 'Three parts per house',
		rule: 'A house has at most three parts: one dominant material for most of the volume, one secondary body in a contrasting material such as cork or stripes, and one small accent such as a disc, a canopy slab or a perforated cube in a signal tone.',
		reason:
			'More kinds per house turn a block into noise; three parts keep each house legible as one object.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-11',
		page: 'material',
		title: 'Matte solids, function colours reserved',
		rule: 'Colour is saturated, matte and solid beside warm neutrals (cork, cream, chocolate brown, grey board), without gradients, weathering or gloss, and every model tone keeps the configured least distance from every flow colour in both themes.',
		reason:
			'Paths pink, water blue, energy yellow, food green and material orange carry function (COLOR-1 to COLOR-3); a model colour must never be mistaken for one, so the palette is tested against them.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-12',
		page: 'material',
		title: 'Few, plain openings',
		rule: 'Openings are few and plain, a recessed dark hole with a thin frame or a flush pale pane, and a panel joint shows as one hairline at most, never as a mullion grid or a window rhythm that reads as realistic fenestration.',
		reason: 'Windows in rows are the strongest sign of a real building; a model shows a few holes.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-13',
		page: 'material',
		title: 'Crisp edges, primitive forms',
		rule: 'Edges are crisp and forms primitive (box, gable, cylinder segment, a flat roof with a simple parapet rim), and the roof plane is one darker or lighter flat tone.',
		reason:
			'A rim and a flat roof tone are how a model reads as a house from above without any surface detail.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-14',
		page: 'material',
		title: 'Light as material',
		rule: 'A house may use light as material once: a translucent panel over a regular grid of glowing dots.',
		reason:
			'Lit acrylic is the one luminous element of the model workshop; used more than once it turns into decoration.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-15',
		page: 'material',
		title: 'Plain by default, detail by salience',
		rule: 'Every house is by default a plain pale volume, its bodies in one white matte tone with hairline edges and no openings, pattern or parts, and one deterministic salience rule grants detail in steps to the subject in focus, a selected house and a capped, seeded few that carry the picture and give orientation (corner houses, the tallest of a block, large merged houses).',
		reason:
			'Most elements read best as a box; some facades and selected buildings make the picture work. Drawing was the whole cost of the editor, so the default must be cheap and already look calm and homogeneous as a town.',
		decided: '2026-11-24',
		demo: { route: '/surfaces', label: 'Model materials' }
	},
	{
		id: 'MAT-16',
		page: 'material',
		title: 'Flat warm strata',
		rule: 'A cut face shows each stratum as one flat step of the warm-neutral ladder.',
		reason: 'A flat tone makes each stratum readable at block scale.',
		decided: '2026-12-04'
	},
	{
		id: 'MAT-17',
		page: 'material',
		title: 'Smooth ground, fine contours',
		rule: 'Terrain is one smooth, pale matte sheet read by fine continuous contour hairlines under soft studio light, with no stepped terrace cliffs, dark slope bands or dotted marks, and every river and lake sits flush in soft banks.',
		reason:
			'A landscape model is shaped from one even sheet, so the contours carry the relief and slopes turned from the light take only a gentle shade. The regional view generalizes dry ground, so narrow terrace risers soften into slopes under vertical exaggeration, while water, beds and the waterline keep their solved heights.',
		decided: '2026-12-06',
		demo: { route: '/landscape', label: 'River valley' }
	}
];

const ui: DesignPrinciple[] = [
	{
		id: 'UI-1',
		page: 'interface',
		title: 'Minimal HUD',
		rule: 'The HUD is minimal: flat blocks, hairlines, the typography of the bible, one color focus and one action per view.',
		reason:
			'Opulent interface drafts drift into a generic look. The HUD of the bible page is the template for every draft.',
		decided: '2026-11-16',
		demo: { route: '/sandbox', label: 'Use the planning controls' }
	},
	{
		id: 'UI-2',
		page: 'interface',
		title: 'Angular and drawn',
		rule: 'Interface graphics are drawn pen axonometry with faceted geometry and dusty pastel fills: no neon, no glow, no glossy 3D.',
		reason: 'The hard-edged quality is the character; showy 3D loses it.',
		decided: '2026-11-17'
	},
	{
		id: 'UI-3',
		page: 'interface',
		title: 'Hero demo, then three explainers',
		rule: 'Each chapter opens with a hero demo that takes the full width, with its one sidebar floating over the view (UI-6), and follows it with exactly three explainers, each a mini view on the left with its text and library modules on the right, where every mini view starts as a still, at most one is live at a time and it returns to its still when left.',
		reason:
			'Readers explore the chapter as a whole in the hero, and a view across the full width gives the scene room to breathe. Three pictures then explain it at a glance. One shared live stage keeps load time and GPU memory constant however many explainers a page shows.',
		decided: '2026-12-07',
		demo: { route: '/landscape', label: 'Explore one of the three explainers' }
	},
	{
		id: 'UI-4',
		page: 'interface',
		title: 'Every page tells its own story',
		rule: 'A bible page carries no cross-reference blocks, link lists or "see chapter" notes; at most a term in the running text links on, as in an encyclopedia.',
		reason:
			'References scatter the reader and make a page depend on others. Each page explains what it shows by itself; the site navigation leads from chapter to chapter.',
		decided: '2026-11-21'
	},
	{
		id: 'UI-5',
		page: 'interface',
		title: 'More icons, less text',
		rule: 'Controls favor one crisp Lucide icon with an accessible name and tooltip over a text button, under a slim sticky top bar that never crowds the view.',
		reason:
			'Short text labels in capitals compete with the drawing and push panels apart. An icon keeps the same meaning in a fraction of the space: theme, view, new terrain, fullscreen, reset and panel tabs carry icons, while names, values and section headings stay in words.',
		decided: '2026-12-02',
		demo: { route: '/interface', label: 'Use the icon controls' }
	},
	{
		id: 'UI-6',
		page: 'interface',
		title: 'One floating sidebar, flat primary controls',
		rule: 'Every lead demo keeps all its controls in one sidebar, with view, seed, preset and step switch flat at the top and only groups of several parameters and the code in collapsible sections; on a desktop the sidebar floats over the top right of the view on a translucent, blurred surface with square corners and a hairline, scrolls on its own when many sections are open and always offers a button to hide and show it; while the code editor is open it docks beside the view; in fullscreen the view fills the screen and the sidebar floats the same way; on a phone it docks as a sheet under the view; a demo with a quick bar, such as the module study, gives a phone a bar right under the view that switches view, fullscreen and settings with 44 px targets and opens the sidebar as a sheet below it, sized so view and sheet share the screen even in landscape, and the canvas carries no measurement box and no buttons.',
		reason:
			'Controls scattered over and around the canvas compete with the drawing and change from chapter to chapter. One frame with the same top bar, view and sidebar everywhere lets each chapter add only its own sections, and the picture stays free of chrome. A floating panel gives the scene the full width, as in a three.js parameter panel, and the reader can put it away to see the whole picture; code needs a steady column of its own, so it docks. A heading over a single control takes as much room as the control and repeats its name, so only real groups fold. A phone sheet that floated over the view would hide half of a scene the camera centres on the whole screen, and a sidebar stacked far below the view would push the view off screen while a setting changes.',
		decided: '2026-12-07',
		demo: { route: '/city', label: 'Hide and show the floating sidebar' }
	}
];

const library: DesignPrinciple[] = [
	{
		id: 'LIB-2',
		page: 'library',
		title: 'Geometry uses slots',
		rule: 'Geometry names slots and scene assigns color and material at one boundary.',
		reason: 'The same shape can take different materials without rebuilding its geometry.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-4',
		page: 'library',
		title: 'Dependencies point downward',
		rule: 'Routes can use any layer, UI stays within its own layer, and the scene, world, domain and core layers depend only on their own layer or the layers below them.',
		reason:
			'Scene projects, world composes, domain defines capabilities and core provides the foundation. Each layer can change without depending on its callers.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-7',
		page: 'library',
		title: 'One entry per module',
		rule: 'Every module exposes named exports through its index.ts and keeps its other files private to the module.',
		reason:
			'A consumer can configure or combine a module through the same documented entry used by its test and fixed-input example.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-8',
		page: 'library',
		title: 'One shared stage',
		rule: 'Only the stage creates renderers, cameras and frame loops.',
		reason: 'Plan, terrain, section, schematic and isometric views use the same stage.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-10',
		page: 'library',
		title: 'Acyclic dependencies',
		rule: 'Files and module folders form graphs without cycles.',
		reason:
			'A cycle can exist between folders even when no individual file imports back into itself.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-11',
		page: 'library',
		title: 'Headless model',
		rule: 'Core, domain and world run in Bun without the DOM, Svelte, Bits UI, Lucide or three.js.',
		reason: 'Geometry, rules and composition can be tested without a browser or renderer.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-12',
		page: 'library',
		title: 'Small domain modules',
		rule: 'A domain module imports at most three other domain modules, with wider composition in world.',
		reason: 'A capability stays focused while world combines capabilities into a complete model.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-13',
		page: 'library',
		title: 'One stylesheet',
		rule: 'All CSS lives in src/app.css and Svelte files use classes without style blocks, inline style attributes or style directives.',
		reason: 'The bible and game share a single place for styles.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-14',
		page: 'library',
		title: 'Controls from the kit',
		rule: 'Raw buttons, inputs, selects and textareas belong in the UI kit, which owns all Bits UI and Lucide imports.',
		reason: 'Pages and demos reuse the same controls and their interaction behavior.',
		decided: '2026-11-22'
	},
	{
		id: 'LIB-15',
		page: 'library',
		title: 'Routes own page content',
		rule: 'Routes own chapter text and page-local widgets, the library cannot import routes and only scene imports three.js.',
		reason: 'Pages assemble library modules. Scene owns the renderer-facing code.',
		decided: '2026-11-22'
	}
];

/** All principles in reading order: page by page, then by number. */
export const designPrinciples: readonly DesignPrinciple[] = [
	...city,
	...forms,
	...grid,
	...growth,
	...color,
	...material,
	...ui,
	...library
];

/**
 * Principles of one bible page in register order.
 * @param page Page that owns the principles.
 * @returns A new array on every call; the entries are the shared, read-only register objects.
 *   Empty when the page owns none.
 */
export function principlesFor(page: PrinciplePage): DesignPrinciple[] {
	return designPrinciples.filter((principle) => principle.page === page);
}
