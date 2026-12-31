<script>
	import { $setSelection as setSelection, $getSelection as getSelection } from 'lexical';
	import { $toggleLink as toggleLink } from '@lexical/link';
	import { getEditor } from '#lib/components/editor/context.js';
	import { UnlinkIcon } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import { $isALinkNode as isALinkNode } from '#lib/lexical/custom.js';
	import { focusEditor } from '#lib/components/editor/utils/focusEditor.js';
	import Wrapper from '../components/Wrapper.svelte';
	import Title from '../components/Title.svelte';
	import EditLink from './EditLink.svelte';

	/**
	 * @typedef {import('#lib/lexical/custom.js').ALinkNode} ALinkNode
	 */

	/**
	 * @type {{ selectedNode: LexicalNode | null }}
	 */
	let { selectedNode = null } = $props();

	/** @type {ALinkNode | undefined} */
	let selectedLink = $state();

	const editor = $derived(getEditor());

	/**
	 * @param {ALinkNode} linkNode
	 */
	const onClickUnlink = (linkNode) => {
		focusEditor(editor);

		editor.update(() => {
			if (isALinkNode(linkNode)) {
				const currentSelection = getSelection();

				if (selectedNode !== selectedLink) {
					linkNode.select();
				}

				toggleLink(null);

				setSelection(currentSelection);
			}
		});
	};

	const updateToolbar = () => {
		editor.read(() => {
			if (!selectedNode) {
				selectedLink = undefined;
				return;
			}

			if (!selectedNode.isAttached()) {
				return;
			}

			if (isALinkNode(selectedNode)) {
				selectedLink = selectedNode;
				return;
			}

			const parents = selectedNode.getParents();

			const closestALinkNodeIndex = parents.findIndex((node) => isALinkNode(node));
			if (closestALinkNodeIndex === -1) {
				selectedLink = undefined;
				return;
			}

			if (closestALinkNodeIndex > 1) {
				selectedLink = undefined;
				return;
			}

			const closestALinkNode = /** @type {ALinkNode} */ (parents[closestALinkNodeIndex]);

			selectedLink = closestALinkNode;
		});
	};

	$effect(() => {
		updateToolbar();
		// This is to re-run updateToolbar when selectedNode is changed.
		// eslint-disable-next-line @typescript-eslint/no-unused-expressions
		() => [selectedNode];
	});
</script>

{#if selectedLink && isALinkNode(selectedLink)}
	{@const node = selectedLink}
	<Wrapper>
		{#snippet title()}
			<Title selectedNode={selectedLink} text="Link">
				<Button
					class="m-0! rounded-none! p-0! hover:bg-violet-500!"
					onclick={() => onClickUnlink(node)}
					title="Unlink"
				>
					<UnlinkIcon />
				</Button>
			</Title>
		{/snippet}

		{#snippet content()}
			<div class="p-2">
				{#key node.getKey()}
					<EditLink selectedNode={node} />
				{/key}
			</div>
		{/snippet}
	</Wrapper>
{/if}
