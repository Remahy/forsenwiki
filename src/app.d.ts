// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces

import type { DefaultSession } from '@auth/sveltekit';
import * as P from '../src/generated/prisma/client';

declare global {
	namespace App {
		interface Error {
			message: string;
			/** Blocks the error is about. */
			blocks?: ErrorBlock[];
			missingArticleIds?: string[];
		}
		interface Locals {
			isModerator: boolean;
			isBlocked: boolean;
			banMessage: string | null;
			kappaLogin?: { sessionId: string; accessToken: string };
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

declare global {
	export type LexicalEditor = import('lexical').LexicalEditor;
	export type LexicalNode = import('lexical').LexicalNode;

	export type Writable<T> = import('svelte/store').Writable<T>;

	export type BaseSelection = import('lexical').BaseSelection;
	export type RangeSelection = import('lexical').RangeSelection;
	export type ElementNode = import('lexical').ElementNode;

	export type ComposerWritable = Writable<{
		getEditor: () => LexicalEditor;
		mergeNewerSave?: (update: string) => Promise<'merged' | 'conflicts' | 'reload'>;
	} | null>;

	export type YDoc = import('@lexical/y').YDoc;
	export type LegacyYDoc = import('yjs').Doc;

	export type YDOCPERSISTENCE = import('./lib/y/drafts').AttachedDraft;

	export namespace Prisma {
		export = P;
	}

	/** A thrown error, or the body of an error response with its status, as the editor pages show it. */
	/** A block an error is about, and what it holds, e.g. "image". */
	export type ErrorBlock = { id: string; label: string };

	export type EditorErrorValue = Error & {
		status?: number;
		statusText?: string;
		blocks?: ErrorBlock[];
		missingArticleIds?: string[];
	};

	export type FileUpload = {
		contentLength: number;
		hash: string;
		fileSnippet: string;
		name: string;
	};
}

declare module '@auth/sveltekit' {
	interface Session {
		user: {
			userSettings: Omit<P.UserSettings, 'userId' | 'id'>;
			/**
			 * By default, TypeScript merges new interface properties and overwrites existing ones.
			 * In this case, the default session user properties will be overwritten,
			 * with the new ones defined above. To keep the default session user properties,
			 * you need to add them back into the newly declared interface.
			 */
		} & DefaultSession['user'];
	}
}

export {};
