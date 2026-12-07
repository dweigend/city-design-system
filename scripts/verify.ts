import { existsSync } from 'node:fs';

async function run(name: string, command: string[], signal?: AbortSignal) {
	const child = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe', signal });
	const [exitCode, stdout, stderr] = await Promise.all([
		child.exited,
		Bun.readableStreamToText(child.stdout),
		Bun.readableStreamToText(child.stderr)
	]);
	if (signal?.aborted) return;
	if (stderr) process.stderr.write(stderr);
	if (stdout) process.stdout.write(stdout);
	if (exitCode !== 0) throw new Error(`${name} failed (exit ${exitCode})`);
	console.log(`pass ${name}`);
}

function hasTestFiles() {
	const files = Bun.spawnSync(
		['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.test.ts'],
		{ stderr: 'inherit' }
	);
	if (files.exitCode !== 0) throw new Error('Could not discover test files');
	return files.stdout
		.toString()
		.split('\0')
		.some((path) => path && existsSync(path));
}

const staticChecks = new AbortController();
try {
	await Promise.all(
		['lint', 'check:boundaries', 'check:skills'].map((name) =>
			run(name, ['bun', 'run', name], staticChecks.signal)
		)
	);
	await run('check', ['bun', 'run', 'check']);
	if (hasTestFiles()) await run('test', ['bun', 'test']);
	else console.log('test skipped (0 test files)');
	await run('build', ['bun', 'run', 'build']);
} catch (error) {
	staticChecks.abort();
	console.error('verify:', error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
