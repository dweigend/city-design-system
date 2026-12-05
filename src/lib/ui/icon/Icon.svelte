<script lang="ts">
	import { defaults } from '../../../config/icon';
	import {
		Box,
		ChevronDown,
		CircleAlert,
		ClipboardPaste,
		Copy,
		CodeXml,
		Dices,
		Download,
		Eraser,
		Image,
		Layers,
		LocateFixed,
		Maximize,
		Minimize,
		Moon,
		MousePointer2,
		PanelRightClose,
		PanelRightOpen,
		Paintbrush,
		Pause,
		Play,
		Plus,
		Redo2,
		Rotate3d,
		RotateCcw,
		Scan,
		SlidersHorizontal,
		Square,
		Sun,
		Trash2,
		Undo2,
		Unlink,
		Upload,
		Workflow,
		X,
		ZoomIn,
		ZoomOut
	} from 'lucide-svelte';
	import type { IconName } from './names';

	const icons = {
		'chevron-down': ChevronDown,
		'locate-fixed': LocateFixed,
		maximize: Maximize,
		minimize: Minimize,
		x: X,
		paintbrush: Paintbrush,
		layers: Layers,
		eraser: Eraser,
		pointer: MousePointer2,
		dices: Dices,
		undo: Undo2,
		redo: Redo2,
		trash: Trash2,
		download: Download,
		upload: Upload,
		sun: Sun,
		moon: Moon,
		code: CodeXml,
		sliders: SlidersHorizontal,
		reset: RotateCcw,
		box: Box,
		square: Square,
		'panel-close': PanelRightClose,
		'panel-open': PanelRightOpen,
		'rotate-3d': Rotate3d,
		image: Image,
		play: Play,
		pause: Pause,
		'zoom-in': ZoomIn,
		'zoom-out': ZoomOut,
		scan: Scan,
		unlink: Unlink,
		workflow: Workflow,
		copy: Copy,
		'clipboard-paste': ClipboardPaste,
		'circle-alert': CircleAlert,
		plus: Plus
	} satisfies Record<IconName, typeof X>;

	interface Props {
		/** Choose a symbol, for example "locate-fixed". */
		name: IconName;
	}

	let { name }: Props = $props();
	const Glyph = $derived(icons[name]);
</script>

<Glyph
	class="control-icon"
	size={defaults.iconSizePx}
	strokeWidth={defaults.iconStrokeWidth}
	aria-hidden="true"
/>
