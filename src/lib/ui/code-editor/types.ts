/** A source diagnostic with optional UTF-16 offsets into the editor document. */
export type Diagnostic = Readonly<{
	message: string;
	from?: number;
	to?: number;
}>;
