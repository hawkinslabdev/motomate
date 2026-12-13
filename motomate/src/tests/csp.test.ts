import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { csp } from '../../csp.config.js';

describe('page content security policy', () => {
	it('allows scripts by nonce only', () => {
		expect(csp?.mode).toBe('nonce');
		expect(csp?.directives?.['script-src']).toEqual(['self']);
	});

	it('gives the theme script in app.html the page nonce', () => {
		const scripts = readFileSync('src/app.html', 'utf8').match(/<script[^>]*>/g) ?? [];
		expect(scripts.length).toBeGreaterThan(0);
		for (const tag of scripts) expect(tag).toContain('nonce="%sveltekit.nonce%"');
	});
});
