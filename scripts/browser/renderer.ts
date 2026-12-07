import type { LaunchOptions } from '@playwright/test';
import { closeSync, openSync } from 'node:fs';

const radeonDevice = '/dev/dri/renderD128';

export function rendererName(): 'swiftshader' | 'radeon' {
	if (process.env.CI === 'true') return 'swiftshader';
	try {
		closeSync(openSync(radeonDevice, 'r+'));
		return 'radeon';
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === 'ENOENT' || code === 'EACCES' || code === 'EPERM') return 'swiftshader';
		throw error;
	}
}

const webGpuArgs = ['--enable-features=Vulkan', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'];

export function rendererOptions(software: boolean): LaunchOptions {
	if (software) {
		// Keep the compositor and Dawn on the same Vulkan driver.
		const env = { ...process.env };
		delete env.VK_DRIVER_FILES;
		delete env.VK_ICD_FILENAMES;
		return { env, args: ['--use-angle=swiftshader', '--use-vulkan=swiftshader', ...webGpuArgs] };
	}
	return {
		channel: 'chrome',
		chromiumSandbox: true,
		ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
		env: { ...process.env, VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/radeon_icd.json' },
		args: ['--use-angle=vulkan', '--use-vulkan=native', ...webGpuArgs]
	};
}
