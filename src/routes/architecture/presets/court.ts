import { createBlockInputs, resolveInput, resolveParams, type InputSchema } from '$lib/core/params';
import type { HouseStyleName } from '$lib/domain/house-court';

// The rule fills the parcel from the frontage and leaves an open court.
export default function court(
	input: Readonly<
		Record<string, string | number | boolean> & {
			style: HouseStyleName;
			height: number;
			width: number;
			complexity: number;
		}
	>,
	schema: InputSchema
) {
	const { height, width, complexity } = input;
	// Try height: 21 in this object and compare the Floor area and Storeys readings.
	const block = resolveParams(createBlockInputs(), { height, width, complexity });
	return { kind: 'request', input: resolveInput(schema, { ...input, ...block }) } as const;
}
