import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import dotenv from 'dotenv';
import dotenvExpand from 'dotenv-expand';
import path from 'path';
import tailwindcss from '@tailwindcss/vite';

// vite needs to work on proper support for Node.js worker_threads...
import modulePathPlugin from './modulePathPlugin.js';

// The workers' code reads process.env, and runs in this process when developing.
dotenvExpand.expand(dotenv.config({ quiet: true }));

// @auth/sveltekit still uses `base`, which SvelteKit 3 removed.
// https://github.com/nextauthjs/next-auth/discussions/13503
/** @type {import('vite').Plugin} */
const authBasePlugin = {
	name: 'auth-base',
	enforce: 'pre',
	transform: (code, id) =>
		id.includes('@auth/sveltekit/')
			? {
					code: code.replace('import { base } from "$app/paths";', 'const base = "";'),
					map: null,
				}
			: undefined,
};

export default defineConfig({
	plugins: [
		tailwindcss(),
		modulePathPlugin(),
		authBasePlugin,
		sveltekit({ adapter: adapter(), alias: { $lib: 'src/lib' } }),
	],
	optimizeDeps: {
		// authBasePlugin doesn't see packages that Vite prepares in advance.
		exclude: ['yjs', '@auth/sveltekit'],
	},
	resolve: {
		dedupe: ['yjs', '@y/y'],
		alias: {
			yjs: path.resolve('./node_modules/yjs/dist/yjs.mjs'),
		},
	},
	ssr: {
		noExternal: ['@lexical/yjs'],
	},
	test: {
		// SvelteKit's version expects a page around it.
		alias: { '$app/env/public': path.resolve('./worker/publicEnv.js') },
		projects: [
			{
				extends: true,
				test: {
					name: 'server',
					include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
					exclude: ['src/**/*.svelte.test.ts', 'src/**/timing.test.ts'],
					// Same DOM the toHTML worker uses.
					environment: 'jsdom',
				},
			},
			{
				extends: true,
				test: {
					name: 'timing',
					include: ['src/**/timing.test.ts'],
					environment: 'jsdom',
					fileParallelism: false,
				},
			},
			{
				extends: true,
				// Mount components with Svelte's client build.
				resolve: { conditions: ['browser'] },
				test: {
					name: 'client',
					include: ['src/**/*.svelte.test.ts'],
					environment: 'jsdom',
				},
			},
		],
	},
});
