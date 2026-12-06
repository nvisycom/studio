import type { Audit, EditSet } from "@nvisy/sdk/datatypes";

/*
 * The redaction seam — the mirror of the detection seam, over the shared
 * `EditSet` the reviewer builds. The server applies edits to a stored detection
 * and returns an output file id; the local engine applies them in-process and
 * returns the redacted bytes. The two produce different outputs, so
 * `RedactionOutput` is a union, and the studio routes the download accordingly.
 */

/**
 * A redaction's output: a server file id (with the redaction behind it, whose
 * certificate vouches for the file), or local bytes to save directly. Either
 * way, `redactedAt` is when it was made.
 */
export type RedactionOutput =
	| {
			kind: "server";
			redactionId: string;
			fileId: string;
			fileName: string;
			redactedAt: string;
	  }
	| { kind: "local"; bytes: Uint8Array; fileName: string; redactedAt: string };

/** Everything a redaction needs, from the studio's detection state. */
export interface RedactionInput {
	/** The detection being redacted (server id, or local run id). */
	detectionId: string;
	/** The reviewer's decisions, if any (a redaction with none applies the
	 *  detected entities as the policy dictates). */
	edits?: EditSet;
	/** The source document's name, which the output is named after. */
	name: string;
	/** The audit, which the local engine redacts from; the server has the
	 *  stored detection. */
	audit: Audit;
}

/** The redaction backend the studio applies edits through. */
export interface RedactionProvider {
	/** Apply the reviewer's edits, producing the redacted output. */
	produce(input: RedactionInput): Promise<RedactionOutput>;

	/** The existing redaction output for a detection, or `null` — restored so the
	 *  panel offers the download without re-running. Locally that's the output
	 *  file the run's redaction wrote, when it has one. `sourceName` is
	 *  the source document's name, so the restored output downloads with a real
	 *  file name (and extension), not the opaque output id. */
	findLatest(
		detectionId: string,
		sourceName?: string,
	): Promise<RedactionOutput | null>;
}
