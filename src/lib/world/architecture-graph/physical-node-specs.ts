import { hollowKinds } from './physical-parameters';
import { bodyModelVersion as version } from './physical-body-ops';
import { createChoiceParameter, type NodeDescription } from './parameter-fields';

const bearing = createChoiceParameter(['bearing'], 'Bearing', ['ground', 'attached']);
const subject = ({ body }: Readonly<Record<string, unknown>>) =>
	typeof body === 'string' ? body : undefined;

export const physicalNodeSpecs = [
	{
		op: 'body-free',
		label: 'Free body',
		requiresAddresses: true,
		create: () => ({ version, bearing: 'ground' }),
		parameters: [bearing],
		subject
	},
	{
		op: 'body-hollow',
		label: 'Hollow',
		requiresAddresses: true,
		create: () => ({ version, kind: 'court' }),
		subject,
		parameters: [createChoiceParameter(['kind'], 'Use', hollowKinds)]
	},
	{
		op: 'body-ribbon',
		label: 'Folded ribbon',
		requiresAddresses: true,
		create: () => ({ version, bearing: 'ground' }),
		parameters: [bearing],
		subject
	},
	{
		op: 'body-polar',
		label: 'Polar and twist frames',
		requiresAddresses: true,
		create: () => ({ version }),
		parameters: []
	},
	{
		op: 'body-cantilever',
		label: 'Cantilever',
		requiresAddresses: true,
		create: () => ({ version }),
		parameters: []
	},
	{
		op: 'body-suspend',
		label: 'Suspension',
		requiresAddresses: true,
		create: () => ({ version }),
		parameters: []
	},
	{
		op: 'constraint-solve',
		label: 'Solve assembly constraints',
		requiresAddresses: true,
		create: () => ({ mode: 'cells' }),
		parameters: [createChoiceParameter(['mode'], 'Mode', ['cells', 'ports'])]
	}
] as const satisfies readonly NodeDescription[];
