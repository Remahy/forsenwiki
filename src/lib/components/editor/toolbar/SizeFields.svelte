<script>
	/**
	 * @typedef {number | 'inherit' | null | undefined} Size
	 */

	/**
	 * @typedef {Object} Props
	 * @property {Size} width
	 * @property {Size} height
	 * @property {number} [originalWidth]
	 * @property {number} [originalHeight]
	 */

	/** @type {Props} */
	let {
		width = $bindable(),
		height = $bindable(),
		originalWidth = 0,
		originalHeight = 0,
	} = $props();

	let keepAspectRatio = $state(true);

	const onWidthInput = () => {
		if (keepAspectRatio && originalWidth && typeof width === 'number') {
			height = Math.round((width * originalHeight) / originalWidth);
		}
	};

	const onHeightInput = () => {
		if (keepAspectRatio && originalHeight && typeof height === 'number') {
			width = Math.round((height * originalWidth) / originalHeight);
		}
	};
</script>

<div class="flex flex-col gap-2">
	<div class="flex gap-4">
		<label class="inline-flex grow flex-col gap-2">
			<span><strong>Width</strong></span>
			<input
				type="number"
				placeholder="Inherit"
				class="input-color w-full rounded-sm p-2"
				bind:value={width}
				oninput={onWidthInput}
			/>
		</label>
		<label class="inline-flex grow flex-col gap-2">
			<span><strong>Height</strong></span>
			<input
				type="number"
				placeholder="Inherit"
				class="input-color w-full rounded-sm p-2"
				bind:value={height}
				oninput={onHeightInput}
			/>
		</label>
	</div>
	{#if originalWidth}
		<label class="flex items-center gap-2">
			<input type="checkbox" bind:checked={keepAspectRatio} />
			Keep aspect ratio
		</label>
	{/if}
</div>
