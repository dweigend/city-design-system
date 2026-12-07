import { execFileSync } from 'node:child_process';
import { readFileSync, readlinkSync } from 'node:fs';

/** Read one Git result without invoking a shell. */
export function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();
}

/** Resolve the current checkout for the default screenshot preview. */
export function findIntegration() {
	return git('.', 'rev-parse', '--show-toplevel');
}
export const previewPort = 5182;
export const slot = [
	'heavy-slot',
	'--exclusive',
	'--mem',
	'2G',
	'--time',
	'600',
	'--wait',
	'900',
	'--'
];

/** Require the actual server slot wrapper among our living ancestors. */
export function requireSlot() {
	const wrapper = Bun.which('heavy-slot');
	for (let pid = process.ppid; pid > 1;) {
		const proc = '/proc/' + pid;
		if (readFileSync(proc + '/cmdline', 'utf8').split('\0')[1] === wrapper) return;
		pid = Number(readFileSync(proc + '/status', 'utf8').match(/^PPid:\s+(\d+)/m)?.[1]);
	}
	throw Error('This command requires heavy-slot. Run ' + slot.join(' ') + ' <command>');
}

/** Verify the current checkout's preview on the default port. */
export function preview(checkout: string, revision: string) {
	return checkoutPreview(checkout, revision, previewPort);
}

/** Verify a preview belongs to the selected clean checkout. */
export function checkoutPreview(checkout: string, revision: string, port: number) {
	if (git(checkout, 'rev-parse', 'HEAD') !== revision || git(checkout, 'status', '--porcelain'))
		throw Error('Preview revision changed or checkout is dirty');
	const listener = execFileSync('ss', ['-Hlnpt', 'sport = :' + port], {
		encoding: 'utf8'
	}).trim();
	const pid = listener.match(/pid=(\d+)/)?.[1];
	if (!pid || readlinkSync('/proc/' + pid + '/cwd') !== checkout)
		throw Error('Expected the preview for ' + checkout + ' on port ' + port);
	const host = listener.split(/\s+/)[3];
	return 'http://' + host.replace(/^0\.0\.0\.0:/, '127.0.0.1:');
}
