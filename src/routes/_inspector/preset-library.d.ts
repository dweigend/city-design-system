declare module 'virtual:preset-library' {
	const library: Record<string, () => Promise<Record<string, unknown>>>;
	export default library;
}
