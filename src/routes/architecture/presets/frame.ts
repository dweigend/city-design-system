// The roofs and piers carry the frame. The west bay holds a room.
export default function frame(
	input: Readonly<Record<string, string | number | boolean> & { sheet: string }>
) {
	// Try { ...input, sheet: 'docking' } to inspect attachment collars on a different carrier.
	return { kind: 'request', input } as const;
}
