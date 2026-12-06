import { describe, expect, test } from 'bun:test';
import {
	readChannel,
	readChannelSteps,
	runChannelContinuation,
	runChannelMigration
} from './index';

const bend = [0, 0, 200, 30, 400, 90, 600, 80, 800, 0];
const parameters = { xy: bend, width: 50, depth: 2, startYear: 0, endYear: 100 };
const decimalYears = { ...parameters, startYear: 1.1, stepYears: 0.1, keyIntervalYears: 1 };

// Each edge is a multiple of 100 m. The incoming limb touches the return limb at exactly a width.
const loop = [-400, 0, 300, 0, 300, 200, 0, 200, 0, 100, -80, 160, -160, 220, -240, 280];

describe('channel migration', () => {
	test('accepts a decimal end year on the integration grid', () => {
		const years: number[] = [];
		const history = runChannelMigration({
			...decimalYears,
			endYear: 1.3,
			onStep: ({ year }) => years.push(year)
		});
		expect(history.endYear).toBe(1.3);
		expect(years).toEqual([1.1, 1.2000000000000002, 1.3]);
	});

	test('reads decimal aliases just outside the stored history boundaries', () => {
		const history = runChannelMigration({ ...decimalYears, startYear: 0.7, endYear: 0.8 });
		expect(history.termination).toBe('complete');
		expect(history.endYear).toBe(0.7999999999999999);
		expect(readChannel(history, 0.8)).toEqual(readChannel(history, history.endYear));
		expect(readChannel(history, 0.6999999999999998)).toEqual(
			readChannel(history, history.startYear)
		);
		expect(() => readChannel(history, 0.85)).toThrow('outside-years');
	});

	test('rejects fractional steps even with a large start year', () => {
		const startYear = 2 ** 52;
		const options = { ...parameters, startYear, stepYears: 4, keyIntervalYears: 4 };
		const history = runChannelMigration({ ...options, endYear: startYear + 8 });
		expect(() => runChannelMigration({ ...options, endYear: startYear + 5 })).toThrow(
			'invalid-years'
		);
		expect(() => runChannelContinuation(history, startYear + 9)).toThrow('invalid-years');
	});

	test('continues to either representation of the next decimal year', () => {
		const history = runChannelMigration({ ...decimalYears, endYear: 1.6 });
		for (const throughYear of [1.7, 1.7000000000000002]) {
			const years: number[] = [];
			const continued = runChannelContinuation(history, throughYear, ({ year }) =>
				years.push(year)
			);
			expect(continued.endYear).toBe(1.7000000000000002);
			expect(years).toEqual([continued.endYear]);
		}
		expect(() => runChannelContinuation(history, 1.65)).toThrow('invalid-years');
	});

	test('continuation matches an uninterrupted run including a partial keyframe interval', () => {
		const whole = runChannelMigration(parameters);
		const short = runChannelMigration({ ...parameters, endYear: 37.5 });
		const continued = runChannelContinuation(short, 100);
		expect(continued.intervals).toEqual(whole.intervals);
		expect(continued.cutoffs).toEqual(whole.cutoffs);
		const data: number[][] = [];
		readChannelSteps(continued, ({ nodesMm }) => data.push(Array.from(nodesMm)));
		readChannelSteps(whole, ({ nodesMm }) => {
			const expected = data.shift();
			if (!expected) throw new Error('Continuation omitted an integration frame');
			expect(Array.from(nodesMm)).toEqual(expected);
		});
		expect(data).toEqual([]);
	});

	test('year reads are detached, repeatable and keep pinned endpoints', () => {
		const history = runChannelMigration(parameters);
		const first = readChannel(history, 21);
		const expected = first.xy.slice();
		first.xy.fill(7);
		history.intervals[0].from.fill(8);
		readChannel(history, 70);
		expect(readChannel(history, 21).xy).toEqual(expected);
		for (const year of [0, 1, 12.5, 37, 100]) {
			const { xy } = readChannel(history, year);
			expect(Array.from(xy.slice(0, 2))).toEqual([0, 0]);
			expect(Array.from(xy.slice(-2))).toEqual([800, 0]);
			for (let i = 2; i < xy.length; i += 2) expect(xy[i]).toBeGreaterThan(xy[i - 2]);
		}
	});

	test('a one-width neck cuts at the next step, with stable ring and ID across key intervals', () => {
		const input = { xy: loop, width: 100, depth: 2, startYear: 0, endYear: 50, rate: 0 };
		const history = runChannelMigration(input);
		const rekeyed = runChannelMigration({ ...input, keyIntervalYears: 5 });
		expect(rekeyed.cutoffs).toEqual(history.cutoffs);
		expect(history.cutoffs).toHaveLength(1);
		const [event] = history.cutoffs;
		expect(event.id).toBe('cutoff/0');
		expect(event.year).toBe(2.5);
		expect(event.neck).toEqual([4, 13]);
		const ringHash = new Bun.CryptoHasher('sha256').update(event.ringMm).digest('hex');
		expect(ringHash).toBe('7b9313caec13a4b59ce170c60b07312ad9faf3c572d12ecec7d09cbc63e67201');
		expect(readChannel(history, 2.49).oxbows).toHaveLength(0);
		expect(readChannel(history, 2.5).xy.length).toBeLessThan(readChannel(history, 2.49).xy.length);
		expect(runChannelMigration({ ...input, width: 99.999 }).cutoffs).toHaveLength(0);
		expect(
			runChannelContinuation(runChannelMigration({ ...input, endYear: 2.5 }), 50).intervals
		).toEqual(history.intervals);
	});

	test('rejects unstable travel and invalid ranges with named errors', () => {
		expect(() => runChannelMigration({ ...parameters, rate: 10000 })).toThrow('unstable-step');
		expect(() => runChannelMigration({ ...parameters, endYear: 101 })).toThrow('invalid-years');
		expect(() => readChannel(runChannelMigration(parameters), -1)).toThrow('outside-years');
	});
});

test('a forkable step context consumes only newly accepted frames on continuation', () => {
	const stepped: number[] = [];
	let builds = 0;
	let copies = 0;
	function context(accepted: number): import('./index').ChannelStepContext {
		return {
			readResistance: () => (accepted % 2 === 0 ? 1 : 0.8),
			addStep: (step) => {
				accepted++;
				stepped.push(step.year);
			},
			copy: () => {
				copies++;
				return context(accepted);
			}
		};
	}
	const short = runChannelMigration({
		...parameters,
		endYear: 25,
		createStepContext: () => {
			builds++;
			return context(0);
		}
	});
	expect(stepped).toHaveLength(11);
	stepped.length = 0;
	const first = runChannelContinuation(short, 32.5);
	expect(stepped).toEqual([27.5, 30, 32.5]);
	stepped.length = 0;
	expect(runChannelContinuation(short, 32.5).intervals).toEqual(first.intervals);
	expect(stepped).toEqual([27.5, 30, 32.5]);
	expect({ builds, copies }).toEqual({ builds: 1, copies: 2 });
});
