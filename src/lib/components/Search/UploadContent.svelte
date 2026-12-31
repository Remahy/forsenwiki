<script>
	import { page } from '$app/state';

	import { UPLOADS_OFF } from '#lib/constants/content.js';
	import { FILE_TYPES, formatMaxBytes, getAcceptedFiles } from '#lib/s3/limits.js';
	import { getPageLimits } from '#lib/s3/pageLimits.js';

	import Spinner from '../Spinner.svelte';
	import Box from '../Box.svelte';
	import Button from '../Button.svelte';
	import { CONTENT_TYPE_BADGES } from './badges';
	import { addFilesToUpload, uploadContentState } from './uploadContentState.svelte.js';

	/** @type {Record<string, string>} */
	const EXTENSIONS = {
		'audio/mpeg': 'mp3',
		'text/plain': 'txt',
		'text/markdown': 'md',
		'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
	};

	const limits = $derived(getPageLimits());

	/** @param {string} type */
	const getExtension = (type) => EXTENSIONS[type] ?? type.split('/').pop();

	/**
	 * @param {number} index
	 */
	const cancelUploadByIndex = (index) => {
		uploadContentState.content.splice(index, 1);
	};

	/** @param {Event} e */
	const handleInputChange = async (e) => {
		uploadContentState.error = '';

		/** @type {HTMLInputElement} */
		const target = /** @type {any} */ (e.target);
		if (target) {
			try {
				await addFilesToUpload(target.files ?? [], page.data.isModerator);
			} catch {
				// noop
			} finally {
				uploadContentState.isLoading = false;
			}
		}
	};
</script>

{#if limits}
	<div class="flex flex-col gap-2">
		<Box class="mb-4 bg-indigo-400/10! p-4 text-sm">
			<p>
				<strong>Limitations:</strong>
			</p>
			<ul class="ml-4.5 list-disc">
				{#each FILE_TYPES as type (type)}
					{@const { types, maxBytes } = limits[type]}
					<li class="mb-2">
						<strong class="inline-block min-w-24">{CONTENT_TYPE_BADGES[type].label}</strong>
						File size {formatMaxBytes(maxBytes)}.
						{#if type === 'image'}
							Max dimensions {limits.image.maxWidth}x{limits.image.maxHeight}.
						{/if}
						Supported types: {types.map(getExtension).join(', ')}
					</li>
				{/each}
				<li>
					<strong>
						Moderators have a global limit of {formatMaxBytes(limits.moderatorMaxBytes)}.
					</strong>
				</li>
			</ul>
		</Box>

		<small>You can upload several files.</small>
		<input
			type="file"
			multiple
			accept={getAcceptedFiles(limits)}
			oninput={handleInputChange}
			class="forsen-wiki-theme-border rounded-sm border p-2"
		/>

		{#if uploadContentState.isLoading}
			<div>
				<Spinner />
			</div>
		{/if}

		{#if uploadContentState.error}
			<span class="font-bold whitespace-pre-line text-red-700"
				>{uploadContentState.error.trim()}</span
			>
		{/if}
	</div>

	<div class="flex flex-col gap-2">
		<strong>Files to upload</strong>

		<ol class="ml-4.5 list-decimal">
			{#each uploadContentState.content as entry, index (entry)}
				<li>
					<div class="inline-flex w-full items-center gap-4">
						<div class="grow">
							<div>
								<strong>File name</strong>
								<small
									class={uploadContentState.content[index].name.length > 80
										? `
										font-bold text-red-500
									`
										: ''}>Max length 80 characters</small
								>
							</div>
							<input
								type="text"
								class="input-color w-full py-4 placeholder:text-inherit/25"
								placeholder={entry.file.name}
								maxlength="80"
								bind:value={uploadContentState.content[index].name}
							/>
						</div>
						<div>
							<Button
								class="bg-transparent! p-0! text-red-500!"
								onclick={() => cancelUploadByIndex(index)}
							>
								<span>Cancel</span>
							</Button>
							{#if entry.file.type}
								<span>({entry.file.type})</span>
							{/if}
						</div>
					</div>
				</li>
			{/each}
		</ol>
	</div>
{:else}
	<span class="font-bold text-red-700">{UPLOADS_OFF}</span>
{/if}
