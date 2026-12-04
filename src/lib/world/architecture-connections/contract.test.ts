import { expect, test } from 'bun:test';
import { example, fixture } from './example';
import { architectureConnections } from './index';

test('a free-span placement stays when contact suggestions are off and wins when they are on', () => {
	const { open } = fixture();
	const suggestions = example().connections;
	expect(suggestions.map(({ spec }) => spec.kind)).toEqual(['collar', 'gangway']);
	const ends = suggestions[1].spec.ends;
	const placed = architectureConnections.connect(
		{ site: open, placed: [], ends },
		{ suggestions: false }
	);
	expect(placed.connections).toMatchObject([
		{ spec: { source: 'placed', kind: 'gangway' }, fit: { role: 'passage' } }
	]);
	const combined = architectureConnections.connect(
		{ site: open, placed: placed.placed },
		{ suggestions: true }
	);
	expect(combined.connections.map(({ spec }) => [spec.kind, spec.source])).toEqual([
		['gangway', 'placed'],
		['collar', 'suggested']
	]);
});

test('side contact yields passage and cap contact carries load in the same layout', () => {
	const { blocked } = fixture();
	const layout = architectureConnections.connect(
		{ site: blocked, placed: [] },
		{ suggestions: true }
	);
	expect(layout.connections.map(({ spec, fit }) => [spec.kind, fit.role])).toEqual([
		['collar', 'load'],
		['collar', 'passage'],
		['collar', 'passage']
	]);
});

test('the placement list returned after blocking a span can never revive that placement', () => {
	const { open, blocked } = fixture();
	const ends = example().connections[1].spec.ends;
	const placed = architectureConnections.connect(
		{ site: open, placed: [], ends },
		{ suggestions: false }
	);
	expect(placed.placed).toHaveLength(1);
	const blockedLayout = architectureConnections.connect(
		{ site: blocked, placed: placed.placed },
		{ suggestions: false }
	);
	expect(blockedLayout).toEqual({ placed: [], connections: [], placement: undefined });
	const reopened = architectureConnections.connect(
		{ site: open, placed: blockedLayout.placed },
		{ suggestions: true }
	);
	expect(reopened.placed).toEqual([]);
	expect(reopened.connections.map(({ spec }) => spec.source)).toEqual(['suggested', 'suggested']);
});

test('a suggested spec supplied as a placement does not persist or render with suggestions off', () => {
	const { open } = fixture();
	const [suggested] = example().connections;
	expect(suggested.spec.source).toBe('suggested');
	const layout = architectureConnections.connect(
		{ site: open, placed: [suggested.spec] },
		{ suggestions: false }
	);
	expect(layout.placed).toEqual([]);
	expect(layout.connections).toEqual([]);
});
