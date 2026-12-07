import type { Vec3 } from '../../core/geometry';
import { createObjectPort, objectPortVersion, type PortFrame } from '../../core/object';
import type { AddressCell, AddressSpace } from '../address-space';
import type { ModuleBody, PortFacing, PortRole } from '../module-body';
import { fitConnection, moduleConnections, type ConnectionSite } from './index';

function port(owner: string, socket: string, role: PortRole, frame: PortFrame, halfWidth: number) {
	return createObjectPort({
		version: objectPortVersion,
		owner,
		socket,
		role,
		frame,
		aperture: [
			[-halfWidth, -1.15],
			[halfWidth, -1.15],
			[halfWidth, 1.15],
			[-halfWidth, 1.15]
		]
	});
}

const up: Vec3 = [0, 0, 1];
const eastward: Vec3 = [1, 0, 0];
const westward: Vec3 = [-1, 0, 0];
const northward: Vec3 = [0, 1, 0];
const southward: Vec3 = [0, -1, 0];

function floor(id: string, x: number, level: number): AddressCell {
	const z = 3 * level;
	return {
		id,
		bay: id,
		level,
		depth: 0,
		planCells: [id],
		parcels: [id],
		joints: [],
		groundJoints: [],
		faces: [
			{
				id: `${id}/floor`,
				vertices: ['a', 'b', 'c', 'd'],
				normal: [0, 0, -1],
				across: null,
				dockable: true,
				loop: [
					[x, 0, z],
					[x, 4, z],
					[x + 4, 4, z],
					[x + 4, 0, z]
				],
				triangles: [
					['a', 'b', 'c'],
					['a', 'c', 'd']
				]
			}
		]
	};
}

export function fixture(halfWidth = 1.65): ConnectionSite {
	const cells = [
		floor('left', 0, 0),
		floor('gap', 4, 0),
		floor('right', 8, 0),
		floor('above', 0, 1)
	];
	const gap = cells[1];
	const floorPatch = gap.faces[0];
	cells[1] = {
		...gap,
		faces: [
			...gap.faces,
			{ ...floorPatch, id: 'gap/roof', loop: floorPatch.loop.map(([x, y]): Vec3 => [x, y, 3]) }
		]
	};
	const cell = (id: string) => cells.find((cell) => cell.id === id);
	const space: AddressSpace = {
		cells,
		cell,
		boundary: (id) => cell(id)?.faces ?? [],
		bayCells: (id) => cells.filter(({ bay }) => bay === id)
	};
	const role = (cell: string, across: string, facing: PortFacing): PortRole => ({
		cell,
		across,
		facing
	});
	const bodies: ModuleBody[] = [
		{
			id: 'm1',
			cells: ['left'],
			patches: [],
			ports: [
				port(
					'm1',
					'west-gap',
					role('left', 'gap', 'side'),
					{ origin: [3.65, 2, 1.5], normal: eastward, u: northward, v: up },
					halfWidth
				),
				port(
					'm1',
					'cap',
					role('left', 'above', 'roof'),
					{ origin: [2, 2, 2.65], normal: up, u: eastward, v: northward },
					1.65
				)
			]
		},
		{
			id: 'm2',
			cells: ['right'],
			patches: [],
			ports: [
				port(
					'm2',
					'east-gap',
					role('right', 'gap', 'side'),
					{ origin: [8.35, 2, 1.5], normal: westward, u: southward, v: up },
					1.65
				)
			]
		},
		{
			id: 'm3',
			cells: ['above'],
			patches: [],
			ports: [
				port(
					'm3',
					'cap',
					role('above', 'left', 'floor'),
					{ origin: [2, 2, 3.35], normal: [0, 0, -1], u: eastward, v: southward },
					1.65
				)
			]
		}
	];
	return {
		site: { space },
		occupancy: new Map([
			['left', 'm1'],
			['right', 'm2'],
			['above', 'm3']
		]),
		bodies
	};
}

export function example() {
	const site = fixture();
	return moduleConnections.matchPorts(site).map((candidate) => fitConnection(candidate, site));
}
