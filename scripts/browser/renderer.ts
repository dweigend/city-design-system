import type { LaunchOptions } from '@playwright/test';

const webGpuArgs = ['--enable-features=Vulkan', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'];

export function rendererOptions(software: boolean): LaunchOptions {
	if (software) {
		// Keep the compositor and Dawn on the same Vulkan driver.
		return { args: ['--use-angle=swiftshader', '--use-vulkan=swiftshader', ...webGpuArgs] };
	}
	return {
		channel: 'chrome',
		chromiumSandbox: true,
		ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
		env: { ...process.env, VK_DRIVER_FILES: '/usr/share/vulkan/icd.d/radeon_icd.json' },
		args: ['--use-angle=vulkan', '--use-vulkan=native', ...webGpuArgs]
	};
}
