<script>
	import { XIcon } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { blockFile } from '#lib/api/blockedFiles/index.js';
	import { MAX_BLOCK_REASON_LENGTH } from '#lib/constants/content.js';
	import { modal } from '#lib/stores/modal.js';
	import Button from './Button.svelte';

	/** @type {{ hash: string, name: string, articleCount: number }} */
	let { hash, name, articleCount } = $props();

	let reason = $state('');
	let message = $state('');
	let isLoading = $state(false);

	const cancel = () => {
		$modal.isOpen = false;
	};

	/** @param {SubmitEvent} event */
	const submit = async (event) => {
		event.preventDefault();
		message = '';
		isLoading = true;

		try {
			const response = await blockFile(hash, reason);

			if (!response.ok) {
				message = (await response.json()).message;
				return;
			}

			await goto(resolve('/blocked-files'));
			cancel();
		} catch (err) {
			console.error(err);
			message = 'Could not block the file. Try again.';
		} finally {
			isLoading = false;
		}
	};
</script>

<form class="modal-color pointer-events-auto relative p-0" onsubmit={submit}>
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">Delete and block</h1>
		<Button
			class="ml-auto inline-flex items-center rounded-lg"
			disabled={isLoading}
			onclick={cancel}
			title="Close"
		>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-4 border-b p-6">
		<p class="wrap-break-word">
			<strong>{name}</strong> will be deleted and can't be uploaded again.
			{#if articleCount}
				It is used in {articleCount}
				{articleCount === 1 ? 'article' : 'articles'}.
			{/if}
		</p>
		<label>
			Reason <small>(uploaders can see it)</small>
			<input
				bind:value={reason}
				required
				maxlength={MAX_BLOCK_REASON_LENGTH}
				class="input-color w-full rounded-sm"
			/>
		</label>
		{#if message}
			<p role="alert" class="text-red-600 dark:text-red-400">{message}</p>
		{/if}
	</main>

	<footer class="flex items-center justify-end gap-2 p-6">
		<Button onclick={cancel} disabled={isLoading}>Cancel</Button>
		<Button type="submit" disabled={isLoading || !reason.trim()}>Delete and block</Button>
	</footer>
</form>
