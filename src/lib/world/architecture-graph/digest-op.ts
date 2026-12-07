import { createMaterialLedger, createVolumePassportRegister } from '../../domain/volume-passport';
import {
	buildDigestAndFruit,
	validateDigestTask,
	type DigestState,
	type DigestTask
} from '../organic-growth';
import type { buildSubsurfaceSite, ModuleVolumeRegister } from '../subsurface-site';
import { createFrontierOp } from './frontier-op';

type Site = ReturnType<typeof buildSubsurfaceSite>;
type Progress = Readonly<{ stepsUsed: number; remaining: readonly DigestTask[] }>;
const progressPort = { name: 'progress', kind: 'organic-progress' } as const;

type DigestInput = Readonly<{
	passports?: DigestState['register'];
	ledger?: DigestState['ledger'];
	modules?: ModuleVolumeRegister;
	site?: Site;
}>;
type DigestOutput = Readonly<
	Required<Omit<DigestInput, 'modules' | 'site'>> & {
		modules?: ModuleVolumeRegister;
		site?: Site;
		progress: Progress;
	}
>;
const modulesPort = { name: 'modules', kind: 'module-passports', optional: true } as const;
const sitePort = { name: 'site', kind: 'subsurface-site', optional: true } as const;
const digestPorts = [
	{ name: 'passports', kind: 'volume-passports' },
	{ name: 'ledger', kind: 'material-ledger' }
];
export const digestAndFruitOp = createFrontierOp<
	DigestInput,
	DigestTask,
	DigestState,
	DigestOutput
>()('digest-and-fruit', {
	inputs: [...digestPorts.map((port) => ({ ...port, optional: true })), modulesPort, sitePort],
	outputs: [...digestPorts, modulesPort, sitePort, progressPort],
	start: (input) => ({
		register:
			input.passports ??
			input.modules?.volumes ??
			input.site?.passports ??
			createVolumePassportRegister([]),
		ledger: input.ledger ?? createMaterialLedger()
	}),
	key: ({ address }) => address,
	validate: validateDigestTask,
	step: (state, task) => buildDigestAndFruit(task, state),
	finish: ({ register, ledger }, progress, { modules, site }) => ({
		passports: register,
		ledger,
		...(modules && { modules: { ...modules, volumes: register } }),
		...(site && { site: { ...site, passports: register } }),
		progress
	})
});
