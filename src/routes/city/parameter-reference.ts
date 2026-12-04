import { cityVolumeParams } from '$lib/domain/city-volume';
import {
	cityFocusDefaults,
	cityFocusPreset,
	cityLatticeInput,
	cityStudyInputs
} from '$lib/scene/city-volume-projection';
import { cityLatticesByPlan } from '$lib/world/city-site';

const descriptions = {
	grid: 'Plan carrier family used by the studies and the growth run.',
	parcels: 'Maximum number of parcels admitted to the study.',
	storeys:
		'Upper limit of the cityscape ridge. The height query expresses the same limit in meters.',
	complexity: 'Varies the district ridge and its concentration of tall buildings.',
	seed: 'Reproduces the valley, plan and growth for the same inputs.',
	city: 'Selects the extent of the city carrier in both views.',
	sinuosity: cityStudyInputs.sinuosity.description,
	relief: cityStudyInputs.relief.description,
	runoff: cityStudyInputs.runoff.description,
	taper: 'Shapes the distant study silhouette.',
	lattice:
		'Chooses the member pattern above the plan. Available patterns depend on the plan family.'
};

const fields = { ...cityStudyInputs, taper: cityVolumeParams.taper, lattice: cityLatticeInput };
export const cityProfiles = [
	{ value: 'auto', label: 'Auto' },
	{ value: 'true', label: 'True scale' }
] as const;
export const cityProfileDefault = cityProfiles[0].value;

export const parameters = Object.entries(fields)
	.map(([name, field]) => {
		const choice = 'options' in field;
		return {
			name,
			label: field.label,
			default: String(field.default),
			values: choice
				? name === 'lattice'
					? [...new Set(Object.values(cityLatticesByPlan).flat())].join(', ')
					: field.options.map(({ value }) => value).join(', ')
				: `${field.min}–${field.max}${field.unit ? ' ' + field.unit : ''}`,
			description: descriptions[name as keyof typeof descriptions]
		};
	})
	.concat([
		{
			name: 'focus',
			label: 'Focus',
			default: `${cityFocusPreset.readFocusChoice(cityFocusDefaults.study).label} (${cityFocusPreset.readFocusChoice(cityFocusDefaults.plan).label} in Plan)`,
			values: cityFocusPreset.choices.join(', '),
			description: 'Changes which study layers are emphasized. Choices depend on the current step.'
		},
		{
			name: 'profile',
			label: 'Profile',
			default: cityProfileDefault,
			values: cityProfiles.map(({ value }) => value).join(', '),
			description: 'Selects automatic vertical scaling or true scale for the study.'
		}
	]);
