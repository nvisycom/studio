/**
 * A queue per key: work handed to it for a key starts once that key's earlier
 * work has settled, so two tasks for one key never interleave, while different
 * keys run side by side. A task that fails doesn't stop the ones after it.
 */
export function keyedQueue() {
	const tails = new Map<string, Promise<unknown>>();
	return <T>(key: string, work: () => Promise<T>): Promise<T> => {
		const run = (tails.get(key) ?? Promise.resolve()).then(work);
		const tail = run.catch(() => undefined);
		tails.set(key, tail);
		// A key with nothing after this task is forgotten once it settles.
		void tail.then(() => {
			if (tails.get(key) === tail) tails.delete(key);
		});
		return run;
	};
}
