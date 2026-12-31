<script>
	import { getType } from '#lib/s3/limits.js';
	import { getPageLimits } from '#lib/s3/pageLimits.js';
	import { uploadModal } from '#lib/stores/modal.js';
	import { XIcon } from '@lucide/svelte';
	import Button from './Button.svelte';
	import AudioPreview from './content/AudioPreview.svelte';
	import ImagePreview from './content/ImagePreview.svelte';
	import VideoPreview from './content/VideoPreview.svelte';
	import LinkButton from './LinkButton.svelte';
	import Spinner from './Spinner.svelte';
	import {
		resetUploadingContentModalGlobals,
		uploadingContentModalGlobals,
	} from './uploadingContentModalGlobals.svelte';

	let { uploading = { count: 0 }, uploaded = [] } = uploadingContentModalGlobals;

	const cancel = () => {
		$uploadModal.isOpen = false;
		resetUploadingContentModalGlobals();
	};
</script>

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">
			{uploading.count ? 'Uploading' : 'Updating'} content
		</h1>
		{#if uploading.count > 0 && $uploadModal.closable}
			<Button class="ml-auto inline-flex items-center rounded-lg" on:click={cancel}>
				<XIcon />
			</Button>
		{/if}
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-16 overflow-hidden border-b p-6">
		{#if uploading.count > 0}
			<div>
				<p>Uploading {uploading.count} files...</p>
				<progress
					class="w-full [&::-moz-progress-bar]:bg-blue-400 [&::-webkit-progress-bar]:rounded-lg [&::-webkit-progress-bar]:bg-slate-300 [&::-webkit-progress-value]:rounded-lg [&::-webkit-progress-value]:bg-blue-400"
					value={uploaded.length}
					max={uploading.count}
				></progress>
				<p>{uploaded.length}/{uploading.count}</p>
			</div>

			{#if uploaded.length}
				<div class="flex flex-wrap justify-between gap-8">
					{#each uploaded as upload (upload.url)}
						{@const type = getType(getPageLimits(), upload.contentType)}
						<div
							class="forsen-wiki-theme-border bg-dark flex w-fit max-w-64 min-w-64 flex-col justify-between gap-2 overflow-hidden rounded-sm border"
						>
							<div class="flex items-center gap-2 p-2" title={upload.name}>
								<LinkButton
									href="/content/{upload.id}"
									target="_blank"
									class="shrink-0 self-start truncate p-2! text-xs"
								>
									<span>View</span>
								</LinkButton>
								<span class="truncate">{upload.name}</span>
							</div>

							{#if type === 'image'}
								<ImagePreview
									src={upload.url}
									name={upload.name}
									className="max-h-32 w-auto! max-w-32!"
								/>
							{:else if type === 'audio'}
								<AudioPreview src={upload.url} />
							{:else if type === 'video'}
								<VideoPreview contentType={upload.contentType} src={upload.url} />
							{:else if type === 'document'}
								<span>Document {upload.url}</span>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		{:else}
			<div class="self-center"><Spinner /></div>
		{/if}
	</main>

	{#if uploading.count > 0 && $uploadModal.closable}
		<footer class="flex items-center justify-end gap-2 p-6">
			<Button on:click={cancel} disabled={uploaded.length < uploading.count}>OK</Button>
		</footer>
	{/if}
</div>
