import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { sveltekit } from '@sveltejs/kit/vite';
import { csp } from './csp.config.js';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { execSync } from 'child_process';
import fs from 'fs';

function resolveVersion(): string {
	if (process.env.VITE_APP_VERSION) return process.env.VITE_APP_VERSION.replace(/^v/, '');
	try {
		return execSync('git describe --tags --abbrev=0', { encoding: 'utf8' })
			.trim()
			.replace(/^v/, '');
	} catch {
		const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
		return pkg.version;
	}
}

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter(),
			// CSRF is enforced in hooks.server.ts to cover all methods/content types and match by hostname (avoiding proxy 403s).
			csrf: { trustedOrigins: ['*'] },
			csp
		})
	],
	define: { __APP_VERSION__: JSON.stringify(resolveVersion()) }
});
