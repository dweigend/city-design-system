import { expect, test } from 'bun:test';
import { required } from '../../core/invariant';
import type { Vec3 } from '../../core/geometry';
import type { TestHouseId } from '../architecture-studies';
import { readTestHouseEvidence, readVariantAcceptance, type AcceptanceInput } from './index';

const seed = 7;
const delta = 0.2;
type Geometry = AcceptanceInput['geometry'];

function measure(input: AcceptanceInput) {
	return readVariantAcceptance({
		generate: () => input,
		seeds: [seed],
		paramChanges: [{ label: 'catalogue specimen', params: undefined }]
	}).report.variants[0];
}

function shift([x, y, z]: Vec3, axis: 0 | 1 | 2): Vec3 {
	if (axis === 0) return [x + delta, y, z];
	if (axis === 1) return [x, y + delta, z];
	return [x, y, z + delta];
}

function moveOpening(geometry: Geometry, group: string, axis: 0 | 1 | 2) {
	const openings = geometry.openings.map((opening) =>
		opening.group === group
			? { ...opening, rimM: opening.rimM.map((p) => shift(p, axis)) }
			: opening
	);
	return { ...geometry, openings };
}

function moveLanding(geometry: Geometry) {
	const index = geometry.links.findIndex(({ role }) => role !== 'support');
	const links = geometry.links.map((link, i) =>
		i === index
			? { ...link, contactsM: [link.contactsM[0], shift(link.contactsM[1], 2)] as const }
			: link
	);
	return { ...geometry, links };
}

function expectViolation(input: AcceptanceInput, geometry: Geometry, rule: string) {
	expect(measure(input).failures).toEqual([]);
	expect(measure({ ...input, geometry }).failures.map((failure) => failure.rule)).toContain(rule);
}

for (const id of ['th-14', 'th-24', 'th-26'] as const) {
	test(`${id} checks each exterior stair landing against its storey and actual side port`, () => {
		const input = readTestHouseEvidence(seed, { id });
		expect(input.landingLinks?.length).toBeGreaterThan(0);
		expect(input.walkablePorts?.length).toBeGreaterThan(0);
		const altered = moveLanding(input.geometry);
		const clean = measure(input);
		expect(clean.failures).toEqual([]);
		const failures = measure({ ...input, geometry: altered }).failures.map(({ rule }) => rule);
		expect(failures).toContain('L1');
		expect(failures).toContain('L7');
		const port = required(input.walkablePorts?.[0], 'stair port').port;
		const ports = input.geometry.ports.filter(
			({ owner, socket }) => owner !== port.module || socket !== port.socket
		);
		expect(
			measure({ ...input, geometry: { ...input.geometry, ports } }).failures.map(({ rule }) => rule)
		).toContain('L7');
	});
}

test('a shifted span threshold fails independently of the resolved contact', () => {
	const input = readTestHouseEvidence(seed, { id: 'th-09' });
	const [door] = input.geometry.openings;
	const geometry = {
		...input.geometry,
		openings: input.geometry.openings.map((opening) =>
			opening.id === door.id ? { ...opening, rimM: opening.rimM.map((p) => shift(p, 2)) } : opening
		)
	};
	expect(measure(input).failures).toEqual([]);
	const failures = measure({ ...input, geometry }).failures.map(({ rule }) => rule);
	expect(failures).toContain('L1');
	expect(failures).toContain('L7');
});

const pilotCases = [
	['H8', 'th-18', 'studio-glazing-bay', 0],
	['H9', 'th-18', 'west-porthole/0', 2],
	['H10', 'th-18', 'tower-slot', 2],
	['H11', 'th-15', 'inner-loggia', 0]
] as const;

for (const [rule, id, group, axis] of pilotCases) {
	test(`${rule} detects a displaced ${group} on ${id}`, () => {
		const input = readTestHouseEvidence(seed, { id });
		expect(input.pilotRelations).toBeDefined();
		expectViolation(input, moveOpening(input.geometry, group, axis), rule);
	});
}

test('H12 detects a displaced spindle stair endpoint', () => {
	const input = readTestHouseEvidence(seed, { id: 'th-24' });
	expect(input.pilotRelations?.stairs).toHaveLength(7);
	expectViolation(input, moveLanding(input.geometry), 'H12');
});

test('H14 detects a displaced floor in the passport-sized roof tray', () => {
	const input = readTestHouseEvidence(seed, { id: 'th-23' });
	const floor = required(input.pilotRelations?.trays?.[0], 'tray relation').floor;
	const faces = input.geometry.faces.map((face) =>
		face.id.body === floor.body && face.id.face === floor.face
			? { ...face, outerM: face.outerM.map((point) => shift(point, 2)) }
			: face
	);
	expectViolation(input, { ...input.geometry, faces }, 'H14');
});

test('L4 detects a missing canopy rib and a displaced opening in an actual repeating group', () => {
	const input = readTestHouseEvidence(seed, { id: 'th-18' });
	const rib = required(input.repeatingBodies?.[0], 'canopy repetition').bodies[1];
	const faces = input.geometry.faces.filter(({ parent }) => parent !== rib);
	expectViolation(input, { ...input.geometry, faces }, 'L4');
	const opening = input.geometry.openings.find(({ group }) => group === 'west-porthole/0');
	const openings = input.geometry.openings.map((member) =>
		member === opening ? { ...member, rimM: member.rimM.map((p) => shift(p, 1)) } : member
	);
	expectViolation(input, { ...input.geometry, openings }, 'L4');
});

test('L8 records real free numbers and rejects a scaffold section resized outside stock', () => {
	const id: TestHouseId = 'th-10';
	const input = readTestHouseEvidence(seed, { id });
	const { measures } = measure(input);
	expect(measures?.freeNumbers).toBe(0);
	const surface = required(
		input.geometry.faces.find(
			({ parent, id }) => parent === 'replaceable-unit-west-pier' && id.face === '["side","2"]'
		),
		'scaffold face'
	);
	const faces = input.geometry.faces.map((face) =>
		face === surface ? { ...face, outerM: face.outerM.map((p) => shift(p, 0)) } : face
	);
	const changed = { ...input.geometry, faces };
	expectViolation(input, changed, 'L8');
	expect(measure({ ...input, geometry: changed }).measures?.pilot.distinctDimensions).not.toBe(
		measures?.pilot.distinctDimensions
	);
});
