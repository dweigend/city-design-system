async function run(name: string, command: string[]) {
	const child = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe' });
	const [exitCode, stdout, stderr] = await Promise.all([
		child.exited,
		Bun.readableStreamToText(child.stdout),
		Bun.readableStreamToText(child.stderr)
	]);
	if (stderr) process.stderr.write(stderr);
	if (stdout) process.stdout.write(stdout);
	if (exitCode !== 0) throw new Error(`${name} failed (exit ${exitCode})`);
	console.log(`pass ${name}`);
}

function reportFailure(error: unknown) {
	console.error('verify:', error instanceof Error ? error.message : error);
	process.exitCode = 1;
}

const staticChecks = await Promise.allSettled(
	['lint', 'check:boundaries', 'check:skills'].map((name) => run(name, ['bun', 'run', name]))
);
for (const result of staticChecks) {
	if (result.status === 'rejected') reportFailure(result.reason);
}
if (!process.exitCode) {
	try {
		await run('check', ['bun', 'run', 'check']);
		await run('test', ['bun', 'test', '--pass-with-no-tests']);
		await run('build', ['bun', 'run', 'build']);
	} catch (error) {
		reportFailure(error);
	}
}
