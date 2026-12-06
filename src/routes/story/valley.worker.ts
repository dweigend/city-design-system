import {
	advanceCityGrowth,
	readCitySnapshot,
	type CityGrowthRun
} from '../../lib/world/city-growth';
import { createTimedPartEncoder } from '../_inspector/timed-parts';
import { geologicalEpochs, readEpochValley } from './epochs';
import { createStoryDrawing } from './drawing';
import { foundStory, milestones, readStoryHandover, scheduleStoryStock } from './growth';
import {
	createStoryEncoder,
	type StoryDrawingFrame,
	type StoryFrame,
	type StoryReply,
	type StoryRequest
} from './timeline';

const eventsPerBatch = 12;

function stream({ requestId, setup }: StoryRequest) {
	const story = foundStory(setup);
	const { site, run: initial, adoptedId } = story;
	const drawing = createStoryDrawing(site, initial, adoptedId);
	const encode = createStoryEncoder();
	const timeline = createTimedPartEncoder();
	let position = 0;
	let sent = 0;
	let pending: StoryFrame[] = [];

	function send(
		payload: Pick<
			Partial<Extract<StoryReply, { kind: 'batch' }>>,
			'checkpoint' | 'fit' | 'valleyFit' | 'handover'
		> = {}
	) {
		const changes = timeline.drain();
		const reply: StoryReply = {
			requestId,
			kind: 'batch',
			...encode(drawing.drain()),
			events: pending,
			changes,
			...payload
		};
		self.postMessage(reply, { transfer: [changes.buffer] });
		pending = [];
	}

	// Event and checkpoint frames can differ even when their calendar year and event count agree.
	function capture({ indices, ...frame }: StoryDrawingFrame): StoryFrame {
		const time = position++;
		timeline.capture(indices, time);
		return { ...frame, time };
	}

	function projectEvents(run: CityGrowthRun) {
		while (sent < run.events.length) {
			pending.push(capture(drawing.draw(readCitySnapshot(run, { kind: 'event', index: sent++ }))));
			if (pending.length === eventsPerBatch) send();
		}
	}

	// Publish the settled founding checkpoint before advancing the simulation.
	const initialSnapshot = readCitySnapshot(initial);
	const first = drawing.draw(initialSnapshot);
	projectEvents(initial);
	send({
		checkpoint: capture(first),
		fit: drawing.fitSettled(initialSnapshot),
		valleyFit: drawing.fit
	});

	// Grow the available range backward from founding, one contiguous position at a time.
	for (const [index, { year, timeS }] of [...geologicalEpochs.entries()].reverse()) {
		const valley = readEpochValley(initial.seed, timeS, site.valley);
		const { indices, ...frame } = drawing.drawEpoch(year, valley);
		const time = index - geologicalEpochs.length;
		timeline.captureInterval(indices, time, time + 1);
		send({ checkpoint: { ...frame, time } });
	}

	let run = scheduleStoryStock(story, setup.preset);
	for (const { year } of milestones.slice(1)) {
		run = advanceCityGrowth(run, year);
		projectEvents(run);
		const snapshot = readCitySnapshot(run);
		const checkpoint = drawing.draw(snapshot);
		send({
			checkpoint: capture(checkpoint),
			...(year === milestones[milestones.length - 1].year && { fit: drawing.fitSettled(snapshot) })
		});
	}
	send({ handover: readStoryHandover(run, adoptedId) });
}

self.onmessage = ({ data }: MessageEvent<StoryRequest>) => {
	try {
		stream(data);
	} catch {
		const reply: StoryReply = { requestId: data.requestId, kind: 'error' };
		self.postMessage(reply);
	}
};
