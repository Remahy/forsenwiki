import { writable } from 'svelte/store';

/**
 * @type {Writable<{component: import('svelte').Component<any>, isOpen?: boolean, isWide?: boolean, disableClose?: boolean, onClose?: () => void, [key: string]: unknown}>}
 */
export const modal = writable();

/**
 * @type {Writable<{component: import('svelte').Component<any>, isOpen?: boolean, [key: string]: unknown}>}
 */
export const uploadModal = writable();

/**
 * @type {Writable<{component: import('svelte').Component<any>, isOpen?: boolean, [key: string]: unknown}>}
 */
export const editorModal = writable();
