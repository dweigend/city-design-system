/** A small deterministic generator (mulberry32). */
export function random(seed: number) {
	let a = seed >>> 0;
	const next = () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const range = ([lo, hi]: readonly [number, number]) => lo + (hi - lo) * next();
	const int = ([lo, hi]: readonly [number, number]) => Math.floor(lo + (hi - lo + 1) * next());
	const pick = <T>(items: readonly T[]) => items[Math.floor(next() * items.length)];
	const shuffle = <T>(items: readonly T[]) => {
		const out = [...items];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(next() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	};
	return { next, range, int, pick, shuffle };
}

export type Rng = ReturnType<typeof random>;
