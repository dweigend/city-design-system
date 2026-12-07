type Node<T> = Readonly<{
	value: T;
	left?: Node<T>;
	right?: Node<T>;
}>;

type Block<T> = Readonly<{
	tree: Node<T>;
	size: number;
	next?: Block<T>;
}>;

/** An immutable, branchable log. Two equal leading trees merge with each append. */
export type Journal<T> = Readonly<{ length: number; head?: Block<T> }>;

export function createJournal<T>(): Journal<T> {
	return { length: /* Exact arithmetic: a new journal has no entries. */ 0 };
}

export function append<T>(journal: Journal<T>, value: T): Journal<T> {
	const first = journal.head;
	const second = first?.next;
	const head =
		first && second && first.size === second.size
			? {
					tree: { value, left: first.tree, right: second.tree },
					size: first.size + second.size + 1,
					next: second.next
				}
			: {
					tree: { value },
					size: /* Exact arithmetic: a singleton holds one entry. */ 1,
					next: first
				};
	return { head, length: journal.length + 1 };
}

export function readLast<T>(journal: Journal<T>): T {
	const head = journal.head;
	if (!head) throw new RangeError('empty-channel-journal');
	return head.tree.value;
}

export function readEntry<T>(journal: Journal<T>, index: number): T | undefined {
	if (index < 0 || index >= journal.length) return undefined;
	let remaining = journal.length - 1 - index;
	for (let block = journal.head; block; block = block.next) {
		if (remaining < block.size) return readTree(block.tree, block.size, remaining);
		remaining -= block.size;
	}
	return undefined;
}

function readTree<T>(tree: Node<T>, size: number, index: number): T {
	if (index === 0) return tree.value;
	const half = (size - 1) / 2;
	const left = index <= half;
	const child = left ? tree.left : tree.right;
	if (!child) throw new Error('incomplete-channel-journal');
	return readTree(child, half, left ? index - 1 : index - half - 1);
}

function* readChronologicalTree<T>(node: Node<T>): Iterable<T> {
	if (node.right) yield* readChronologicalTree(node.right);
	if (node.left) yield* readChronologicalTree(node.left);
	yield node.value;
}

function* readChronologicalBlocks<T>(block: Block<T>): Iterable<T> {
	if (block.next) yield* readChronologicalBlocks(block.next);
	yield* readChronologicalTree(block.tree);
}

export function* readJournal<T>(journal: Journal<T>): Iterable<T> {
	if (journal.head) yield* readChronologicalBlocks(journal.head);
}
