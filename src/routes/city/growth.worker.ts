import { createCityGrowthProjection } from '$lib/scene/city-volume-projection';
import type { Drawable } from '$lib/scene/surface';
import { readCitySnapshot } from '$lib/world/city-growth';
import { advanceCityExample, foundCity } from './growth-example';
import type { CityGrowthInput, GrowthFrame, GrowthReply } from './growth-wire';

function send(reply: GrowthReply) {
	self.postMessage(reply);
}

function stream(input: CityGrowthInput) {
	const { site, run: initial } = foundCity(input);
	const draw = createCityGrowthProjection(site, initial);
	const indices = new WeakMap<Drawable, number>();
	const eventsPerBatch = 8;
	let totalParts = 0;
	let frames: GrowthFrame[] = [];
	let parts: Drawable[] = [];

	function flush(done = false) {
		send({ kind: 'batch', frames, parts, done });
		frames = [];
		parts = [];
	}

	function add(snapshot: ReturnType<typeof readCitySnapshot>) {
		frames.push({
			year: snapshot.year,
			holdings: snapshot.holdings.length,
			eventCount: snapshot.eventCount,
			indices: draw(snapshot).map((part) => {
				const previous = indices.get(part);
				if (previous !== undefined) return previous;
				const index = totalParts++;
				indices.set(part, index);
				parts.push(part);
				return index;
			})
		});
		if (frames.length === eventsPerBatch) flush();
	}

	add(readCitySnapshot(initial));
	flush();
	let run = initial;
	while (run.throughYear < run.recipe.endYear) {
		const { next, frames: committed } = advanceCityExample(run);
		for (const snapshot of committed) add(snapshot);
		if (frames.length) flush();
		run = next;
	}
	flush(true);
}

self.onmessage = ({ data }: MessageEvent<CityGrowthInput>) => {
	try {
		stream(data);
	} catch {
		send({ kind: 'error' });
	}
};
