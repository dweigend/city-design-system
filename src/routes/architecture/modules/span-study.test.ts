import { expect, test } from 'bun:test';
import { study } from '../../../../scripts/config/span-acceptance';
import { hasSpanPortFit, spanStock } from '../../../lib/domain/module-connection';
import { readPortKey, readPortRef } from '../../../lib/domain/module-body';
import { createArchitecturePipelineDoc } from '../../../lib/world/architecture-graph';
import { readVariantAcceptance } from '../../../lib/world/variant-acceptance';
import { defaultSpanMode, generate, readSpanStudy, type SpanStudyParams } from './span-study';

const seed = study.spanChangeSeed;

test('the study opens on a visible deck span (#267)', () => {
	const opened = readSpanStudy(seed);
	expect(opened.mode).toBe(defaultSpanMode);
	expect(opened.doc).toEqual(readSpanStudy(seed, { mode: 'deck' }).doc);
	expect(opened.geometry.spanBearings?.length).toBe(1);
});

test('span off preserves the previous graph and publishes no span outputs', () => {
	const off = readSpanStudy(seed, { mode: 'off' });
	expect(off.doc.nodes.some(({ op }) => op === 'body-span' || op === 'body-support')).toBe(false);
	expect(off.geometry.links).toEqual([]);
	expect(off.geometry.spanSolids).toBeUndefined();

	const input = {
		addressSpace: { lattice: 'box', sizing: { datumZ: 0, levelHeightM: 4 } },
		suggestions: false,
		system: 'stack'
	} as const;
	expect(createArchitecturePipelineDoc({ ...input, bodySpans: [] })).toEqual(
		createArchitecturePipelineDoc(input)
	);
});

test.each(['deck', 'tube', 'stair'] as const)(
	'%s lands across frames with two founded columns',
	(mode) => {
		const { geometry, bearing, gravity } = readSpanStudy(seed, { mode });
		const spans = geometry.links.filter(({ role }) => role !== 'support');
		expect(spans).toHaveLength(1);
		const [span] = spans;
		expect(span.role).toBe(mode);
		const ports = new Map(geometry.ports.map((port) => [readPortKey(readPortRef(port)), port]));
		for (const [i, ref] of span.ends.entries()) {
			const port = span.endPorts?.[i];
			expect(geometry.cutPorts.some(({ source }) => readPortKey(source) === readPortKey(ref))).toBe(
				true
			);
			expect(port && hasSpanPortFit(port, [span.contactsM[i]])).toBe(true);
		}
		const frames = span.ends.map(
			(ref) => geometry.faces.find(({ parent }) => parent === ref.module)?.frame
		);
		expect(new Set(frames).size).toBe(2);
		expect(geometry.openings).toHaveLength(2);
		for (const { id, host } of geometry.openings) {
			expect(geometry.faces.some(({ opening, role }) => opening === id && role === 'pocket')).toBe(
				true
			);
			expect(
				geometry.faces.some(
					({ source, holesM }) =>
						source.body === host.body && source.face === host.face && holesM.length > 0
				)
			).toBe(true);
		}

		const supports = geometry.links.filter(({ role }) => role === 'support');
		expect(supports).toHaveLength(2);
		for (const {
			id,
			ends,
			contactsM: [top, bottom]
		} of supports) {
			expect(top.slice(0, 2)).toEqual(bottom.slice(0, 2));
			expect(top[2]).toBeGreaterThan(bottom[2]);
			expect(ports.get(readPortKey(ends[1]))?.frame.origin).toEqual(bottom);
			expect(bearing.graph.joints.find((joint) => joint.id === `${id}/foot`)?.position).toEqual(
				bottom
			);
			expect(gravity.members.find((member) => member.id === id)?.verticalKN).toBe(
				spanStock.supportLoadKN
			);
		}
		expect(gravity.unsupported).toEqual([]);
	}
);

test('blocking material yields a clearance reason and publishes no partial links or supports', () => {
	const { geometry } = readSpanStudy(seed, { mode: 'deck', blocked: true });
	expect(geometry.spanRejections?.map(({ reason }) => reason)).toEqual([
		'Span clearance blocked by blocker'
	]);
	expect(geometry.links).toEqual([]);
	expect(geometry.spanSolids).toBeUndefined();
});

test('the eight seeds change the ensemble and pass the world-space acceptance checks', () => {
	const params: SpanStudyParams = { mode: 'deck' };
	const seen = study.spanSeeds.map((seed) => readSpanStudy(seed, params));
	expect(new Set(seen.map(({ frames }) => JSON.stringify(frames))).size).toBe(
		study.spanSeeds.length
	);
	expect(new Set(seen.map(({ bodies }) => bodies.length)).size).toBeGreaterThan(1);
	const { report } = readVariantAcceptance({
		generate,
		seeds: study.spanSeeds,
		paramChanges: [{ label: 'Seed', params }]
	});
	expect(report.variants.flatMap(({ failures }) => failures)).toEqual([]);
	expect(report.coherent).toBe(study.spanSeeds.length);
});
