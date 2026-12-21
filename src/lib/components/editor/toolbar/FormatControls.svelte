<script>
	import TextFormatButtons from './TextFormatButtons/index.svelte';
	import FontSelect from './FontSelect.svelte';
	import ElementSelect from './ElementSelect.svelte';
	import ElementAlignmentButtons from './ElementAlignmentButtons.svelte';

	/** @type {{ isCompact?: boolean }} */
	let { isCompact = false } = $props();
</script>

<ElementSelect {isCompact} />
<FontSelect {isCompact} />
<TextFormatButtons />
<ElementAlignmentButtons {isCompact} />
