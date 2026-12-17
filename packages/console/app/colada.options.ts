import type { PiniaColadaOptions } from "@pinia/colada";
import { PiniaColadaRetry } from "@pinia/colada-plugin-retry";
import { isUnreachable } from "#console/utils/errors";

/**
 * Pinia Colada's options for every app on this layer. The Nuxt module reads
 * them from each app's root `colada.options.ts`, which re-exports this file.
 *
 * A query whose server isn't there retries with backoff (1, 2, 4, 8, 16
 * seconds), long enough for a server that's starting. The query stays pending
 * meanwhile, so a page keeps its loader instead of flashing an error. Any
 * error from a server that answered is final at once.
 */
export default {
	plugins: [
		PiniaColadaRetry({
			retry: (failures, error) => failures < 5 && isUnreachable(error),
		}),
	],
} satisfies PiniaColadaOptions;
