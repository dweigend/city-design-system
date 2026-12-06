const maximumStepIndexError = /* Exact arithmetic: roundoff correction spans at most a billionth of a step. */ 1e-9;

export function resolveStepPosition(year: number, startYear: number, stepYears: number) {
	const position = (year - startYear) / stepYears;
	const index = Math.round(position);
	if (
		position === index ||
		!Number.isSafeInteger(index) ||
		Math.abs(position - index) > maximumStepIndexError
	)
		return position;
	const elapsedYears = index * stepYears;
	const errorYears = Math.abs(year - (startYear + elapsedYears));
	// Allow for rounding in the input years and the multiply-add that reconstructs a step year.
	const roundoffYears =
		Number.EPSILON * Math.abs(startYear) +
		Number.EPSILON * Math.abs(elapsedYears) +
		Number.EPSILON * Math.abs(year);
	return errorYears <= roundoffYears ? index : position;
}
