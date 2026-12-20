import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';

import type { SearchResult } from '$lib/api/search';
import SearchPicker from './SearchPicker.svelte';

const ITEMS: SearchResult[] = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
	id,
	title: `item-${id}`,
	rawTitle: `Item ${id}`,
	createdTimestamp: '2026-12-20T00:00:00.000Z',
}));

let component: ReturnType<typeof mount> | undefined;
let columnCount = 1;

beforeEach(() => {
	columnCount = 1;
	Element.prototype.scrollIntoView = vi.fn();

	// jsdom has no layout, so place each option on its grid row.
	Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
		configurable: true,
		get(this: HTMLElement) {
			const index = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0;
			return Math.floor(index / columnCount) * 100;
		},
	});
});

afterEach(() => {
	if (component) {
		unmount(component);
		component = undefined;
	}
	document.body.replaceChildren();
	delete (HTMLElement.prototype as { offsetTop?: number }).offsetTop;
});

const option = createRawSnippet((item: () => SearchResult, linkTabIndex: () => number) => ({
	render: () => '<span></span>',
	setup: (node) => {
		$effect(() => {
			node.textContent = item().rawTitle;
			(node as HTMLElement).dataset.linkTabIndex = String(linkTabIndex());
		});
	},
}));

const render = ({
	items = ITEMS,
	query = '',
	search = {},
}: {
	items?: SearchResult[];
	query?: string;
	search?: Partial<{ isSearching: boolean; hasMore: boolean; loadMore: () => Promise<void> }>;
} = {}) => {
	const onpick = vi.fn();

	component = mount(SearchPicker, {
		target: document.body,
		props: {
			search: {
				results: items,
				isSearching: false,
				isLoadingMore: false,
				hasMore: false,
				error: '',
				loadMore: async () => {},
				...search,
			},
			query,
			label: 'Search images',
			itemsLabel: 'images',
			emptyText: 'No images found.',
			onpick,
			option,
		},
	});

	flushSync();

	const input = document.body.querySelector<HTMLInputElement>('[role=combobox]')!;

	const press = (key: string) => {
		const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
		input.dispatchEvent(event);
		flushSync();
		return event;
	};

	const getActiveIndex = () =>
		input.getAttribute('aria-activedescendant')?.split('-option-')[1] ?? null;

	return {
		input,
		onpick,
		press,
		getActiveIndex,
		getHeading: () => document.body.querySelector('strong')?.textContent?.trim(),
		getOptions: () => [...document.body.querySelectorAll<HTMLElement>('[role=option]')],
	};
};

test('the heading follows the sort order, and shows the query once one is typed', () => {
	const { getHeading } = render();
	expect(getHeading()).toBe('Newest images');

	const select = document.body.querySelector<HTMLSelectElement>('select[title=Sort]')!;
	select.value = 'asc';
	select.dispatchEvent(new Event('change', { bubbles: true }));
	flushSync();
	expect(getHeading()).toBe('Oldest images');

	unmount(component!);
	component = undefined;
	document.body.replaceChildren();

	expect(render({ query: ' cat ' }).getHeading()).toBe('Results for "cat"');
});

test('arrow keys move through a list and Enter picks the active option', () => {
	const { press, getActiveIndex, onpick } = render();
	expect(getActiveIndex()).toBeNull();

	press('ArrowDown');
	press('ArrowDown');
	expect(getActiveIndex()).toBe('1');

	press('ArrowUp');
	press('ArrowUp');
	expect(getActiveIndex()).toBe('0');

	press('ArrowDown');
	press('Enter');
	expect(onpick).toHaveBeenCalledWith(ITEMS[1]);
});

test('Enter picks the top result while typing, without arrowing first', () => {
	const { press, getActiveIndex, onpick } = render({ query: 'item' });

	expect(getActiveIndex()).toBe('0');
	press('Enter');
	expect(onpick).toHaveBeenCalledWith(ITEMS[0]);
});

test('nothing is active or picked while a search is still running', () => {
	const { press, getActiveIndex, onpick } = render({
		query: 'item',
		search: { isSearching: true },
	});

	expect(getActiveIndex()).toBeNull();
	press('Enter');
	expect(onpick).not.toHaveBeenCalled();
});

test('in a grid, Up and Down move by a row and Left and Right by one', () => {
	columnCount = 3;
	const { press, getActiveIndex } = render();

	press('ArrowDown');
	expect(getActiveIndex()).toBe('0');

	press('ArrowDown');
	expect(getActiveIndex()).toBe('3');

	press('ArrowRight');
	expect(getActiveIndex()).toBe('4');

	press('ArrowUp');
	expect(getActiveIndex()).toBe('1');

	press('ArrowLeft');
	expect(getActiveIndex()).toBe('0');
});

test('Left and Right keep moving the caret until the user arrows into the grid', () => {
	columnCount = 3;
	const { press, getActiveIndex } = render({ query: 'item' });

	expect(press('ArrowRight').defaultPrevented).toBe(false);
	expect(getActiveIndex()).toBe('0');

	press('ArrowDown');
	expect(press('ArrowLeft').defaultPrevented).toBe(true);
	expect(getActiveIndex()).toBe('2');
});

test('Left and Right never leave the caret in a list', () => {
	const { press, getActiveIndex } = render();

	press('ArrowDown');
	expect(press('ArrowRight').defaultPrevented).toBe(false);
	expect(getActiveIndex()).toBe('0');
});

test('typing hands the arrow keys back to the query', () => {
	columnCount = 3;
	const { input, press, getActiveIndex } = render();

	press('ArrowDown');
	press('ArrowRight');
	expect(getActiveIndex()).toBe('1');

	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
	expect(press('ArrowRight').defaultPrevented).toBe(false);
});

test('clicking an option picks it', () => {
	const { getOptions, onpick } = render();

	getOptions()[2].click();
	expect(onpick).toHaveBeenCalledWith(ITEMS[2]);
});

test('only the active option offers a Tab stop for its link', () => {
	const { press, getOptions } = render();
	const getTabIndexes = () =>
		getOptions().map((element) => element.querySelector('span')?.dataset.linkTabIndex);

	expect(getTabIndexes()).toEqual(['0', '-1', '-1', '-1', '-1', '-1']);

	press('ArrowDown');
	press('ArrowDown');
	press('ArrowDown');
	expect(getTabIndexes()).toEqual(['-1', '-1', '0', '-1', '-1', '-1']);
});

test('the empty text shows only when a finished search found nothing', () => {
	render({ items: [] });
	expect(document.body.textContent).toContain('No images found.');

	unmount(component!);
	component = undefined;
	document.body.replaceChildren();

	render({ items: [], search: { isSearching: true } });
	expect(document.body.textContent).not.toContain('No images found.');
});

test('Load more asks the search for the next page', () => {
	const loadMore = vi.fn(async () => {});
	render({ search: { hasMore: true, loadMore } });

	[...document.body.querySelectorAll('button')]
		.find((button) => button.textContent?.includes('Load more'))
		?.click();
	expect(loadMore).toHaveBeenCalledOnce();
});
