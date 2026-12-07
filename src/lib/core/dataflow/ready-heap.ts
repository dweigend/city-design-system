import { compareText } from './document';

export function createReadyHeap<T extends { node: { id: string } }>() {
	const nodes: T[] = [];
	const before = (a: T, b: T) => compareText(a.node.id, b.node.id) < 0;
	const children = /* Exact arithmetic: binary heap branching factor. */ 2;
	function push(node: T) {
		let i = nodes.length;
		nodes.push(node);
		while (i > 0) {
			const parent = Math.floor((i - 1) / children);
			if (!before(node, nodes[parent])) break;
			nodes[i] = nodes[parent];
			i = parent;
		}
		nodes[i] = node;
	}
	function pop() {
		const first = nodes[0];
		const last = nodes.pop();
		if (!last || !nodes.length) return first;
		let i = 0;
		while (i * children + 1 < nodes.length) {
			let child = i * children + 1;
			const right = child + 1;
			if (right < nodes.length && before(nodes[right], nodes[child])) child = right;
			if (!before(nodes[child], last)) break;
			nodes[i] = nodes[child];
			i = child;
		}
		nodes[i] = last;
		return first;
	}
	return { push, pop };
}
