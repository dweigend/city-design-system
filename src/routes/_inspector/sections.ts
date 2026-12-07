// Reserved prefixes let a domain group named "code" coexist with the editor (#351).
/** Accordion value of the code editor section. */
export const codeSection = 'shell:code';

/** Accordion value of the parameter group with the given domain ID. */
export function groupSection(id: string): string {
	return `group:${id}`;
}

/** Splits the open accordion values into the open sections and the code editor state. */
export function readOpenSections(values: readonly string[]) {
	return {
		sections: values.filter((value) => value !== codeSection),
		codeOpen: values.includes(codeSection)
	};
}

/** Joins the open sections and the code editor state into accordion values. */
export function writeOpenSections(sections: readonly string[], codeOpen: boolean): string[] {
	return codeOpen ? [...sections, codeSection] : [...sections];
}
