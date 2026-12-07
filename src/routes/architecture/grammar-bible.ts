type GenerativeMethod = {
	title: string;
	pillar: 'B' | 'C' | 'E';
	operation: string;
	tracking: string;
};

export const generativeMethods: readonly GenerativeMethod[] = [
	{
		title: 'Split Grammar',
		pillar: 'B',
		operation: 'Recursively divide a shape along its axes with proportional or repeated splits.',
		tracking: 'Open · #199'
	},
	{
		title: 'Shape Grammar',
		pillar: 'B',
		operation:
			'Match marked subshapes under translation, rotation, and scale. Rewrite the match and remove its marker to terminate.',
		tracking: 'Open · #250'
	},
	{
		title: 'CGA Shape',
		pillar: 'B',
		operation:
			'Apply rules in a shape’s local scope. Extract oriented components such as roof and side faces for further rules.',
		tracking: 'Open · #199'
	},
	{
		title: 'CGA++',
		pillar: 'B',
		operation:
			'Coordinate level datums across buildings so bridges, decks, and tubes share their landing elevations.',
		tracking: 'Open · #251'
	},
	{
		title: 'Model Synthesis / WFC',
		pillar: 'B',
		operation:
			'Propagate local adjacency and pattern constraints through a field. In the proposed two-level approach, global height bands and frames bound the local solve.',
		tracking: 'Open, paused · #240'
	},
	{
		title: 'Boundary Tiling',
		pillar: 'E',
		operation: 'Match Wang tile edge labels to build nonperiodic facade, roof, or ground fields.',
		tracking: 'Open · #252'
	},
	{
		title: 'Discrete Aggregation',
		pillar: 'B',
		operation:
			'Grow an assembly along curves or through fields by matching typed ports and rejecting collisions.',
		tracking: 'Open · #253'
	},
	{
		title: 'Graph Grammar',
		pillar: 'B',
		operation:
			'Rewrite 3D spatial multigraphs via DPO (L ← K → R) with dangling-edge preservation and symmetry groups in core, realized through SE(3) port-frame closure and clearance verdicts across District, House, and Module Unit scales.',
		tracking: 'Open · #254'
	},
	{
		title: 'L-System',
		pillar: 'B',
		operation:
			'Rewrite symbols in parallel. Interpret the sequence as extrusion, shift, branch, and termination operations.',
		tracking: 'Open · #255'
	},
	{
		title: 'Form Finding',
		pillar: 'C',
		operation:
			'Relax a pinned cable or membrane net toward equilibrium and measure the residual force.',
		tracking: 'Open · #256'
	},
	{
		title: 'Facade Grammar',
		pillar: 'E',
		operation:
			'Infer split lines and repeated bays from a facade image and express them as rules that can run at other sizes.',
		tracking: 'Open · #257'
	},
	{
		title: 'Floor Plan Synthesis',
		pillar: 'B',
		operation:
			'Arrange a room program with moves and swaps to meet adjacency constraints and produce the building outline.',
		tracking: 'Open · #258'
	},
	{
		title: 'Topology Optimization',
		pillar: 'C',
		operation:
			'Solve a material density field for given loads and supports, then contour it into structural members.',
		tracking: 'Open · #259'
	}
];

export const historicalCardProvenance =
	'Test Houses, Step 1 analysis (#186 and #187). The #190 captions preserve the original pairings. #200 found that some pairings show different operations.';

export const operationSheetNote =
	'#202 calls for one seeded sheet per operation and requests 19 sheets. Its list contains 20 identifiers (G1, B1–B8, T1–T3, V1–V2, and S1–S6). The owner has yet to reconcile that count.';

export const illustrationNote =
	'In the December 6 #203 review, David approved 4 method sheets as-is (Floor Plan Synthesis, L-System, Topology Optimization, CGA++), marked 2 to extend beyond boxes (Facade Grammar, Split Grammar), and marked 6 to revise or deepen (P8 3D folding with cuts/unfolding without th-16, Model Synthesis / WFC in 3D and arbitrary grids, Shape Grammar, 3D Graph Grammar rewriting, multi-volume non-90° CGA Shape, and 3D interlocking Discrete Aggregation). Overall #203 sign-off remains open.';

export const historicalCards = [
	{
		id: 'P1',
		title: 'Stacking and offset',
		caption: 'th-14, th-26',
		operation:
			'Separate face-to-face attachment (B1) from ensemble offsets (B2) and layered stacking (B3).'
	},
	{
		id: 'P2',
		title: 'Merging and penetration',
		caption: 'th-01, th-15',
		operation:
			'Separate fusion, which joins volumes, from insertion, which forms a pocket or opens a face.'
	},
	{
		id: 'P3',
		title: 'Cutouts and subtraction',
		caption: 'th-15, th-22',
		operation:
			'B5 covers addressed voids. The revised reading identifies strict grid order in th-22.'
	},
	{
		id: 'P4',
		title: 'Nesting and framing',
		caption: 'th-12, th-10',
		operation: 'Separate the body and infill from the supporting frame and the independent shell.'
	},
	{
		id: 'P5',
		title: 'Joining and exterior circulation',
		caption: 'th-03, th-13',
		operation:
			'Separate docking from the exterior stair, ramp, and landing in V2. The revised reading identifies an ensemble of offset volumes in th-03.'
	},
	{
		id: 'P6',
		title: 'Growth along a core',
		caption: 'th-07, th-24',
		operation:
			'Compose height-band limits with core docking (B8) and keep layered stacking separate under B3.'
	},
	{
		id: 'P7',
		title: 'Cantilever and suspension',
		caption: 'th-25, th-17',
		operation:
			'Distinguish a cantilever’s resisting moment from tension in hangers. The revised reading identifies hung levels, modules, and cladding in the frame of th-17.'
	},
	{
		id: 'P8',
		title: 'Planar slicing and folding',
		caption: 'th-21',
		operation:
			'Separate cutting a body with a plane from 3D folding of connected plates, including cuts and unfolding (th-16 dropped in #203).'
	},
	{
		id: 'P9',
		title: 'Repetition and rhythm',
		caption: 'th-10, th-06',
		operation:
			'Establish a repeat interval and declare which bays, modules, or stories to skip (#248).'
	},
	{
		id: 'P10',
		title: 'Rotation, tilt, and faceting',
		caption: 'th-05, th-17',
		operation:
			'Separate local-frame transforms from changes to the body’s faces. The revised reading identifies insertion and twist in th-05.'
	},
	{
		id: 'P11',
		title: 'Roof figure, surface roles, and sponge accents',
		caption: 'th-03, th-22',
		operation:
			'Separate roof form and porous geometry from the S1–S6 surface operations. S6 covers roof occupancy.'
	}
] as const;
