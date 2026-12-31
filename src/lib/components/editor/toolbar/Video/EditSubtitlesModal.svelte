<script>
	import { ExternalLinkIcon, Trash2Icon, XIcon } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import { modal } from '#lib/stores/modal.js';
	import { STATIC_DOMAIN } from '#lib/environment/environment.js';
	import { uploadContentState } from '#lib/components/Search/uploadContentState.svelte.js';
	import LinkButton from '#lib/components/LinkButton.svelte';
	import Select from '#lib/components/Select.svelte';
	import SearchPicker from '#lib/components/Search/Picker/SearchPicker.svelte';
	import ContentResult from '#lib/components/Search/Picker/ContentResult.svelte';
	import {
		createKappaWikiSearch,
		createPagedSearch,
	} from '#lib/components/Search/Picker/pagedSearch.svelte.js';
	import { deleteSubtitle, setSubtitles } from '../../plugins/VideoEmbed/VideoEmbed';
	import { bcp47 } from '../../plugins/VideoEmbed/bcp47';

	/**
	 * @typedef {import('../../plugins/VideoEmbed/VideoEmbed').Subtitle} Subtitle
	 * @typedef {import('#lib/api/search/index.js').SearchResult} SearchResult
	 */

	/**
	 * @typedef {Object} Props
	 * @property {string} [src]
	 * @property {Subtitle[]} [subtitles]
	 * @property {(data: import('../../plugins/VideoEmbed/VideoEmbed').VideoEmbedPayload) => void} onSubmit
	 */

	/** @type {Props} */
	let { src = $bindable(''), subtitles = $bindable([]), onSubmit } = $props();

	/** @type {Subtitle[] | undefined} */
	let newSubtitles = $state(subtitles);

	let searchQuery = $state('');
	/** @type {import('#lib/constants/search.js').SearchOrder} */
	let orderBy = $state('relevance');

	/** @param {{ id: string, rawTitle: string, title: string }} value */
	const handleSelect = ({ id, rawTitle, title }) => {
		const fauxNode = { __subtitles: newSubtitles };

		newSubtitles = setSubtitles(fauxNode, [
			{ id, language: '', src: title, title: rawTitle },
		]).__subtitles;
	};

	/** @param {string} subtitleSrc */
	const handleDeleteSubtitle = (subtitleSrc) => {
		const fauxNode = { __subtitles: newSubtitles };

		newSubtitles = deleteSubtitle(fauxNode, subtitleSrc).__subtitles;
	};

	/**
	 * @param {HTMLSelectElement | HTMLInputElement} input
	 * @param {Subtitle} subtitle
	 */
	const handleSubtitleChange = (input, subtitle) => {
		const key = input.dataset.key || '';

		if (!['language', 'title'].includes(key)) {
			return;
		}

		const fauxNode = { __subtitles: newSubtitles };

		newSubtitles = setSubtitles(fauxNode, [{ ...subtitle, [key]: input.value }]).__subtitles;
	};

	const handleSubmit = () => {
		onSubmit({ subtitles: newSubtitles });

		$modal.isOpen = false;
	};

	const cancel = () => {
		$modal.isOpen = false;
	};

	const getSearchParams = () => ({
		query: searchQuery.trim(),
		types: ['content'],
		contentTypes: ['document'],
		orderBy,
	});

	const search = createPagedSearch(getSearchParams);
	const kappaWiki = createKappaWikiSearch(getSearchParams);
</script>

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">Edit subtitles</h1>
		<Button class="ml-auto inline-flex items-center rounded-lg" on:click={cancel}>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-16 overflow-hidden border-b p-6">
		<figure
			class="forsen-wiki-theme-border bg-dark mx-auto flex min-h-50 min-w-50 items-center justify-center border"
		>
			{#key newSubtitles}
				<video controls crossorigin="anonymous">
					<source src="{STATIC_DOMAIN}/{src}" />
					{#each newSubtitles as subtitle (subtitle.src)}
						{@const language = bcp47.find((l) => l.lang === subtitle.language)?.label}
						<track
							srclang={subtitle.language}
							label="{subtitle.title} ({language})"
							src="{STATIC_DOMAIN}/{subtitle.src}"
							kind="subtitles"
						/>
					{/each}
				</video>
			{/key}
		</figure>

		<div>
			<div class="prose dark:prose-invert relative mt-2 flex max-w-[unset]">
				<table class="w-full table-auto">
					{#if newSubtitles?.length}
						<thead>
							<tr>
								<th></th>
								<th>Title</th>
								<th>Language</th>
								<th></th>
							</tr>
						</thead>
					{/if}
					<tbody>
						{#each newSubtitles as subtitle (subtitle.src)}
							<tr>
								<td>
									<LinkButton
										href="/content/{subtitle.src}"
										target="_blank"
										class="inline-flex items-center p-2! text-xs no-underline"
									>
										<ExternalLinkIcon size={16} />
									</LinkButton>
								</td>
								<td class="max-w-xs">
									<input
										class="input-color w-full rounded-sm p-2"
										data-key="title"
										onchange={(evt) => handleSubtitleChange(evt.currentTarget, subtitle)}
										value={subtitle.title}
									/>
								</td>
								<td class="max-w-xs">
									<Select
										class="input-color w-full rounded-sm p-2"
										data-key="language"
										onchange={(/** @type {{ currentTarget: HTMLSelectElement }} */ evt) =>
											handleSubtitleChange(evt.currentTarget, subtitle)}
										value={subtitle.language}
									>
										{#each bcp47 as language (language.lang)}
											<option value={language.lang}>{language.label}</option>
										{/each}
									</Select>
								</td>
								<td>
									<Button
										class="bg-red-600 p-2! text-sm font-bold hover:bg-red-700"
										on:click={() => handleDeleteSubtitle(subtitle.src)}
									>
										<Trash2Icon size={16} /> <span>Delete</span>
									</Button></td
								>
							</tr>
						{:else}
							<tr>
								<th><p>No subtitles added.</p></th>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>

		<SearchPicker
			{search}
			{kappaWiki}
			bind:query={searchQuery}
			bind:orderBy
			label="Search subtitle files"
			placeholder="Name or uploader"
			emptyText="No subtitle files found."
			heightClass="h-64"
			isSelected={(/** @type {SearchResult} */ result) =>
				!!newSubtitles?.find((subtitle) => subtitle.src === result.title)}
			onpick={handleSelect}
		>
			{#snippet option(/** @type {SearchResult} */ result, linkTabIndex)}
				<ContentResult {result} {linkTabIndex} />
			{/snippet}
		</SearchPicker>
	</main>

	<footer class="flex items-center justify-end gap-2 p-6">
		<Button on:click={cancel}>Cancel</Button>
		<Button on:click={handleSubmit} disabled={uploadContentState.isLoading}>Save</Button>
	</footer>
</div>
