import { readPointBar } from './index';

export function example() {
	return [500, 1000, 1500].map((age) => readPointBar(1, age, 2));
}
