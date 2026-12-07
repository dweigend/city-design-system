import { readPhysicalLoadCase } from './physical-bearing-case';
import { readSpanLoadCase } from './span-bearing-case';
import type { BearingLayout, StructuralLoadCase, StructureSite } from './systems';

/** Adds authored span and physical bearings to a resolved case, preserving declared failures. */
export function readSupplementedLoadCase(
	site: StructureSite,
	layout: BearingLayout,
	base: StructuralLoadCase
) {
	const withSpans = readSpanLoadCase(site, layout, base);
	if (typeof withSpans === 'string') {
		return { ok: false as const, code: 'invalid-span-bearing' as const, message: withSpans };
	}
	try {
		return { ok: true as const, value: readPhysicalLoadCase(site, layout, withSpans) };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return { ok: false as const, code: 'invalid-bearing-layout' as const, message: error.message };
	}
}
