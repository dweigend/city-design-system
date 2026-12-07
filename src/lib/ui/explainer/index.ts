/** Module: Lays out a picture beside a short text and the library modules behind it. */
/** Explain one idea, for example <Explainer number="01" title="Ground from drainage" … />. */
export { default as Explainer } from './Explainer.svelte';
/** Group explainers in a labelled list, for example <ExplainerList label="How it works">. */
export { default as ExplainerList } from './ExplainerList.svelte';
/** Name a module behind an explainer, for example { module: 'domain/valley', … }. */
export type { ExplainerModule } from './module';
