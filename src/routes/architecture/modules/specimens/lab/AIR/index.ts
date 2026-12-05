import type { LabScene } from '../../../lab/kit';

/** Air lab (AIR): each `./th-*.ts` module contributes scenes under `airScenes`.
 * `?lab=air-th23-v1` shows one of them. Modules are discovered at build time. */
type AirModule = Readonly<{ airScenes?: Readonly<Record<string, () => LabScene>> }>;

const modules = import.meta.glob<AirModule>('./th-*.ts', { eager: true });

export function readAirLab(id: string): LabScene | undefined {
	for (const module of Object.values(modules)) {
		const scene = module.airScenes?.[id];
		if (scene) return scene();
	}
	return undefined;
}
