<script>
	import { getContext, onMount } from 'svelte';
	import { ChevronRightIcon, XIcon } from '@lucide/svelte';
	import Divider from '#lib/components/Divider.svelte';
	import { STREAMER_NAME } from '#lib/environment/wiki.js';

	/** @type {ComposerWritable} */
	const c = getContext('COMPOSER');

	let disableCount = $state(true);

	let wordsCount = $state(0);
	let characterCount = $state(0);
	let streamerCount = $state(0);
	// let linkCount = 0;
	// let memeCount = 0;

	/** @param {string | null} [text] */
	const countStreamer = (text) => {
		return (text?.toLowerCase().split(STREAMER_NAME.toLowerCase()).length ?? 1) - 1;
	};

	/** @param {string | null} [text] */
	const countCharacters = (text) => {
		return text?.replace(/[\W]+/g, '').length || 0;
	};

	/** @param {string | null} [text] */
	const countWords = (text) => {
		return text?.match(/\b\S+\b/g)?.length || 0;
	};

	onMount(() => {
		c.subscribe((composer) => {
			if (composer === null) {
				return;
			}

			const editor = composer.getEditor();

			editor.registerUpdateListener(() => {
				editor.read(() => {
					if (disableCount) {
						return;
					}

					const { innerText } = editor.getRootElement() || {};
					wordsCount = countWords(innerText);
					characterCount = countCharacters(innerText);
					streamerCount = countStreamer(innerText);
				});
			});
		});
	});
</script>

<div class="flex grow items-center leading-none uppercase">
	<button class="flex items-center p-1" onclick={() => (disableCount = !disableCount)}>
		{#if !disableCount}
			<XIcon size="16" />
		{:else}
			<ChevronRightIcon size="16" />
		{/if}
	</button>

	{#if !disableCount}
		<div class="flex items-center gap-1">
			{#if wordsCount || characterCount || streamerCount}
				<small><span class="font-bold">Words:</span> {wordsCount}</small>
				<Divider />
				<small><span class="font-bold">Characters:</span> {characterCount}</small>
				<Divider />
				<small><span class="font-bold">{STREAMER_NAME}:</span> {streamerCount}</small>
				<Divider />
				<!--<span><span class="font-bold">Links:</span> <span>{linkCount}</span></span>-->
			{:else}
				<small>Focus the editor to start the count.</small>
			{/if}
		</div>
		<!--
			<div class="flex flex-col gap-1">
				<span><span class="font-bold">Memes:</span> <span>{memeCount}</span></span>
			</div>
		-->
	{/if}
</div>
