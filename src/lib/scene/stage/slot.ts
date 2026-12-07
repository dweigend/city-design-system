/** Lets stages that replace each other in one place share a single device. Each stage takes a
 * turn: it may open once every earlier turn was closed, and it closes its own turn with the
 * deletion of its stage. A page that swaps such a stage therefore never holds the old and the
 * new device at the same time. */
export function createStageSlot() {
	let last: Promise<void> = Promise.resolve();
	return {
		/** Takes the next turn. `ready` resolves when every earlier turn was closed. `close` ends
		 * this turn once it was ready and `deleted` settled; a stage that never opened passes
		 * nothing. A failed deletion frees the slot as well. */
		take() {
			const ready = last;
			let free = () => {};
			last = new Promise<void>((resolve) => (free = resolve));
			return {
				ready,
				close(deleted?: Promise<unknown>) {
					void ready.then(() => deleted).then(free, free);
				}
			};
		}
	};
}

/** One device slot for stages that replace each other. */
export type StageSlot = ReturnType<typeof createStageSlot>;
