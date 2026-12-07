import { readChannel, runChannelMigration } from './index';

export function example() {
	const history = runChannelMigration({
		xy: [0, 0, 200, 30, 400, 90, 600, 80, 800, 0],
		width: 50,
		depth: 2,
		startYear: 0,
		endYear: 50
	});
	return readChannel(history, 25);
}
