// th-24: navy spindle core, green terrace plates + wedge, butter-yellow cantilevers, pink zigzag stair.
import { Build, deg, type LabHouse, type V3 } from './kit';

export type Th24 = {
	bearing: number;
	elevation: number;
	coreH: number;
	plates: number;
	wedge: boolean;
	yellowReach: number;
	stair: boolean;
	glassShaft: boolean;
	walls: boolean;
	trees: boolean;
	zoom: number;
	upperW: number;
	twin: boolean;
	spiral: boolean;
	maze: boolean;
};

export const th24Base: Th24 = {
	bearing: 45,
	elevation: 30,
	coreH: 40,
	plates: 3,
	wedge: true,
	yellowReach: 7,
	stair: true,
	glassShaft: true,
	walls: true,
	trees: true,
	zoom: 1.25,
	upperW: 5,
	twin: false,
	spiral: false,
	maze: false
};

function courtyard(b: Build, p: Th24) {
	b.box('base', [0, 0, -0.5], [26, 26, 0.5]);
	if (!p.walls) return;
	const h = 2.4;
	const t = 0.3;
	const walls: [V3, V3][] = [
		[
			[3, -2, 0],
			[7, t, h]
		],
		[
			[6.5, -4.5, 0],
			[t, 5, h]
		],
		[
			[4, -7, 0],
			[5, t, h]
		],
		[
			[1.5, -8.5, 0],
			[t, 3, h]
		],
		[
			[-2, -5, 0],
			[5, t, h]
		],
		[
			[-4.5, -7, 0],
			[t, 4, h]
		],
		[
			[8, 1, 0],
			[t, 6, h]
		],
		[
			[10, 4, 0],
			[4, t, h]
		],
		[
			[10, -2, 0],
			[4, t, h]
		],
		[
			[12, 1, 0],
			[t, 6, h]
		]
	];
	for (const [at, size] of walls) b.box('paperWall', at, size);
	if (p.maze) {
		const more: [V3, V3][] = [
			[
				[0, -10, 0],
				[8, t, h]
			],
			[
				[-4, -10, 0],
				[t, 3, h]
			],
			[
				[4, -10.5, 0],
				[t, 2, h]
			],
			[
				[7, -8, 0],
				[3, t, h]
			],
			[
				[-6.5, -4.5, 0],
				[t, 3, h]
			],
			[
				[-2, -3, 0],
				[t, 4, h]
			],
			[
				[9, -6, 0],
				[t, 4, h]
			]
		];
		for (const [at, size] of more) b.box('paperWall', at, size);
	}
	b.box('navy', [-6.5, -2, 0], [4, 3, 2.4]);
}

export function buildTh24(p: Th24): LabHouse {
	const b = new Build();
	courtyard(b, p);
	const H = p.coreH;
	b.box('navy', [0, 0, 0], [2.6, 3.2, H]);
	if (p.glassShaft) b.box('glass', [-2.2, 0, 7], [1.8, 2.4, 22], 0, 'glass');

	// Green terrace plates on the left and the wedge on the right.
	for (let i = 0; i < p.plates; i++) {
		const z = 8 + i * 1.6;
		b.box('sage', [-3, -1.5, z], [10 - i * 0.6, 8, 0.5]);
		b.box('olive', [-3, -1.5, z + 0.5], [9.6 - i * 0.6, 7.6, 0.25]);
	}
	if (p.wedge) {
		const z0 = 12.5;
		b.hexa('olive', [
			[1.3, -5, z0 + 1],
			[11, -5, z0 - 0.5],
			[11, 3, z0 - 0.5],
			[1.3, 3, z0 + 1],
			[1.3, -5, z0 + 4.5],
			[10, -5, z0 + 4],
			[10, 3, z0 + 4],
			[1.3, 3, z0 + 4.5]
		]);
	}
	if (p.spiral)
		for (let i = 0; i < 6; i++) {
			const a = (i * Math.PI) / 2;
			const z = 5 + i * 5.5;
			b.box(i % 2 ? 'butter' : 'sage', [Math.cos(a) * 4.5, Math.sin(a) * 4.5, z], [5, 5, 0.6]);
		}
	// Small glass-walled green tray.
	b.box('olive', [1.5, -2.5, 17.5], [6, 5, 0.4]);
	b.box('glass', [1.5, -2.5, 17.9], [5.6, 4.6, 2.2], 0, 'glass');

	// Butter-yellow cantilevers.
	const Y = p.yellowReach;
	b.hexa('butter', [
		[-1.3, -4, 16],
		[-1.3 - Y * 0.7, -4, 18],
		[-1.3 - Y * 0.7, 2, 18],
		[-1.3, 2, 16],
		[-1.3, -4, 21.5],
		[-1.3 - Y * 0.8, -4, 22],
		[-1.3 - Y * 0.8, 2, 22],
		[-1.3, 2, 21.5]
	]);
	b.box('butter', [Y * 0.55, -1, 21], [Y + 2, 7, 2]);
	b.box('butter', [Y * 0.6, -1.2, 23.1], [Y + 2.4, 7.2, 2]);
	b.box('butter', [-Y - 1, 3, 27], [p.upperW, 7, 6]);
	if (p.twin) {
		b.box('navy', [-Y - 1, 3, 0], [1.4, 1.4, 27]);
		b.box('navy', [Y * 0.9, -1, 0], [1.4, 1.4, 21]);
	}
	b.box('glass', [-3.5, 1.5, 27], [4, 5, 5.5], 0, 'glass');

	// Peach bridges and the pink zigzag stair.
	b.beam('peach', [-Y + 1, 2, 28], [-1.3, 1, 30], 1.2, 0.3);
	b.beam('peach', [-3.5, -3, 23], [-1.3, -1, 24.5], 1.2, 0.3);
	if (p.stair) {
		b.zigzag('terracotta', [2.0, 0, 25.5], H - 1, 'y', 4, 3.2, 1.0);
		b.zigzag('terracotta', [0.3, -2.3, 13.5], 21, 'x', 3, 2.6, 0.9);
	}
	b.box('peach', [1.5, 0.5, H], [6, 5, 0.5]);
	b.cyl('butter', [1.5, 0, 31], 1.6, 0.8, 16);
	b.box('navy', [0, -1.5, H + 1.2], [2.6, 2.6, 0.25]);

	if (p.trees)
		for (const at of [
			[-10, 4, 0],
			[-10, 7, 0],
			[-7, 8, 0],
			[8, -10, 0],
			[10, -9, 0],
			[-6, -11, 0],
			[-4, -12, 0]
		] as V3[])
			b.tree(at, 4.2, 1.0);

	return {
		title: 'th-24 spindle with cantilevers',
		drawables: b.parts,
		fit: { bearing: deg(p.bearing), elevation: deg(p.elevation), fill: 0.86, zoom: p.zoom }
	};
}
