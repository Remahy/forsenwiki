<script>
	import { refreshAll } from '$app/navigation';
	import { unblockFile } from '#lib/api/blockedFiles/index.js';
	import Box from '#lib/components/Box.svelte';
	import Container from '#lib/components/Container.svelte';
	import Link from '#lib/components/Link.svelte';
	import StreamerModeShow from '#lib/components/StreamerModeShow.svelte';
	import { SITE_NAME } from '#lib/environment/wiki.js';

	/** @type {import('./$types').PageProps} */
	let { data } = $props();

	let message = $state('');
	let isLoading = $state(false);

	/** @param {string} hash */
	const unblock = async (hash) => {
		message = '';
		isLoading = true;

		try {
			const response = await unblockFile(hash);

			if (!response.ok) {
				message = (await response.json()).message;
			}

			await refreshAll();
		} catch (err) {
			console.error(err);
			message = 'Could not unblock the file. Try again.';
		} finally {
			isLoading = false;
		}
	};
</script>

<svelte:head>
	<title>Blocked files - {SITE_NAME}</title>
</svelte:head>

<Container>
	<Box class="flex grow flex-col gap-2 overflow-hidden p-4">
		<div class="box-heading-wrapper mb-2">
			<h2 class="text-2xl">Blocked files</h2>
		</div>

		{#if message}
			<p role="alert">{message}</p>
		{/if}

		<ul>
			{#each data.blockedFiles as { hash, reason, createdTimestamp, blockedBy } (hash)}
				<li class="p-2 odd:bg-black/10 dark:odd:bg-white/5">
					<p class="wrap-break-word"><strong>{reason}</strong></p>
					<p class="break-all"><small>{hash}</small></p>
					<small class="flex flex-wrap gap-x-2">
						<span title={createdTimestamp.toUTCString()}>
							Blocked {createdTimestamp.toDateString()}
							{#if blockedBy}
								by
								<StreamerModeShow>
									<Link href="/user/{blockedBy.id}">{blockedBy.name}</Link>
								</StreamerModeShow>
							{/if}
						</span>
						<button
							type="button"
							class="link cursor-pointer"
							disabled={isLoading}
							onclick={() => unblock(hash)}>Allow uploading it again</button
						>
					</small>
				</li>
			{:else}
				<li>No files are blocked.</li>
			{/each}
		</ul>
	</Box>
</Container>
