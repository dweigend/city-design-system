import { expect, test } from 'bun:test';
import { study } from '../../../../scripts/config/span-acceptance';
import { hasSpanPortFit, spanReach, spanStock } from '../../../lib/domain/module-connection';
import { readPortKey, readPortRef } from '../../../lib/domain/module-body';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { createEditedNode, createStudyRunner } from '../../../lib/world/architecture-studies';
import { createArchitecturePipelineDoc } from '../../../lib/world/architecture-graph';
import { readVariantAcceptance } from '../../../lib/world/variant-acceptance';
import {
	defaultSpanMode,
	generate,
	readSpanStudy,
	spanStudyReach,
	createSpanModeDoc,
	type SpanStudyParams
} from './span-study';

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

test('the shortest supported deck bears on the landing walls and keeps the bay below clear', () => {
	const { geometry, bearing, gravity, addressed } = readSpanStudy(seed, {
		maxSpanM: spanStudyReach.min
	});
	const brackets = geometry.links.filter(({ role }) => role === 'support');
	expect(brackets).toHaveLength(2);
	expect(geometry.links.find(({ role }) => role === 'deck')).toBeDefined();
	const ports = new Map(geometry.ports.map((port) => [readPortKey(readPortRef(port)), port]));
	for (const {
		id,
		ends: [, lower],
		contactsM: [top, bottom]
	} of brackets) {
		expect(['west', 'east']).toContain(lower.module);
		expect(ports.get(readPortKey(lower))?.frame.origin).toEqual(bottom);
		expect(bottom[2]).toBeGreaterThan(addressed.lattice.datumZ);
		expect(top[2]).toBeGreaterThan(bottom[2]);
		expect(bearing.graph.joints.find(({ id: joint }) => joint === `${id}/foot`)?.support).toBe(
			'free'
		);
		expect(gravity.members.find(({ id: member }) => member === id)?.verticalKN).toBe(
			spanStock.supportLoadKN
		);
	}
	expect(gravity.unsupported).toEqual([]);
	expect(gravity.balanced).toBe(true);
	const off = readSpanStudy(seed, { maxSpanM: spanStudyReach.min, mode: 'off' });
	expect(gravity.appliedKN - off.gravity.appliedKN).toBeCloseTo(2 * spanStock.supportLoadKN);
	const { report } = readVariantAcceptance({
		generate,
		seeds: [seed],
		paramChanges: [{ label: 'Minimum reach', params: { maxSpanM: spanStudyReach.min } }]
	});
	expect(report.variants.flatMap(({ failures }) => failures)).toEqual([]);
});

test.each(['deck', 'tube', 'stair'] as const)('minimum %s reach fits the seeded wings', (mode) => {
	for (const seed of [11, 19, 23, 24, 38, 42, 46]) {
		const { geometry, maxSpanM } = readSpanStudy(seed, { mode, maxSpanM: spanReach.min });
		expect(maxSpanM).toBe(spanStudyReach.min);
		expect(geometry.links.some(({ role }) => role === mode)).toBe(true);
	}
});

test('the span recipe Graph control switches through off without replacing positioned nodes', () => {
	const base = readSpanStudy(seed);
	const setMode = (doc: GraphDoc, mode: string) => {
		const next = {
			...doc,
			nodes: doc.nodes.map((node) =>
				node.op === 'span-ensemble' ? createEditedNode(node, 'choices.mode', mode) : node
			)
		};
		return createSpanModeDoc(next, doc);
	};
	const runner = createStudyRunner();
	const off = setMode(base.doc, 'off');
	expect(off.nodes.some(({ op }) => op === 'body-span')).toBe(false);
	const still = runner.readRun(off, base.inputs, { seed });
	expect(still.ok && still.value.geometry?.links).toEqual([]);
	const again = setMode(off, 'deck');
	expect(again.nodes.find(({ op }) => op === 'place-study-bodies')).toBe(
		base.doc.nodes.find(({ op }) => op === 'place-study-bodies')
	);
	const fitted = runner.readRun(again, base.inputs, { seed });
	expect(fitted.ok && fitted.value.geometry).toEqual(base.geometry);
});

test('switching to off works when the span recipe omits explicit choices.mode', () => {
	const base = readSpanStudy(seed);
	const implicitDoc: GraphDoc = {
		...base.doc,
		nodes: base.doc.nodes.map((node) => {
			if (node.op !== 'span-ensemble') return node;
			const params = (node.params ?? {}) as { choices?: Record<string, unknown> };
			const restChoices = Object.fromEntries(
				Object.entries(params.choices ?? {}).filter(([key]) => key !== 'mode')
			);
			return { ...node, params: { ...params, choices: restChoices } };
		})
	};
	const nextDoc: GraphDoc = {
		...implicitDoc,
		nodes: implicitDoc.nodes.map((node) =>
			node.op === 'span-ensemble' ? createEditedNode(node, 'choices.mode', 'off') : node
		)
	};
	const off = createSpanModeDoc(nextDoc, implicitDoc);
	expect(off.nodes.some(({ op }) => op === 'select-span-ports' || op === 'body-span')).toBe(false);
	const runner = createStudyRunner();
	const result = runner.readRun(off, base.inputs, { seed });
	expect(result.ok && result.value.geometry?.links).toEqual([]);
});
