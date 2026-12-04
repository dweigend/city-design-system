import { createOpRegistry, type Op } from './index';

const add = {
	id: 'add',
	ports: { inputs: ['number'], outputs: ['sum'] },
	run: (input, { by }) => ({ ok: true, value: input + by })
} satisfies Op<number, number, { by: number }>;

export function example() {
	return createOpRegistry([add]).get('add')?.run(2, { by: 3 });
}
