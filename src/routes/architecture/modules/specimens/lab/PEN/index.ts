import type { LabScene } from '../../../lab/kit';

/** Penetration lab (PEN): each `./mech*.ts` module contributes scenes under `penScenes`.
 * `?lab=pen-m1-v2` shows one of them. Modules are discovered at build time. */
type PenModule = Readonly<{ penScenes?: Readonly<Record<string, () => LabScene>> }>;

const modules = import.meta.glob<PenModule>('./mech*.ts', { eager: true });

export function readPenLab(id: string): LabScene | undefined {
	for (const module of Object.values(modules)) {
		const scene = module.penScenes?.[id];
		if (scene) return scene();
	}
	return undefined;
}
