import { describe, expect, it } from 'vitest';
import { appearanceAttrs, mergeAppearance, parseAppearance } from '#lib/utils/appearance.js';

describe('parseAppearance', () => {
	it('keeps known keys with allowed values', () => {
		expect(parseAppearance({ dark: 'black', accent: 'teal', text: 'large' })).toEqual({
			dark: 'black',
			accent: 'teal',
			text: 'large'
		});
	});

	it('drops unknown keys and values', () => {
		expect(parseAppearance({ dark: 'neon', theme: 'dark', density: 'compact' })).toEqual({
			density: 'compact'
		});
	});

	it('parses JSON strings and rejects malformed input', () => {
		expect(parseAppearance('{"motion":"reduce"}')).toEqual({ motion: 'reduce' });
		expect(parseAppearance('{bad')).toEqual({});
		expect(parseAppearance(undefined)).toEqual({});
		expect(parseAppearance('"black"')).toEqual({});
	});
});

describe('appearanceAttrs', () => {
	it('builds html attributes only from parsed values', () => {
		expect(appearanceAttrs(parseAppearance({ dark: 'black', accent: '"><script>' }))).toBe(
			'data-dark="black" '
		);
		expect(appearanceAttrs({})).toBe('');
	});
});

describe('mergeAppearance', () => {
	it('takes text and density from the device and the rest from the account', () => {
		expect(
			mergeAppearance(
				{ accent: 'teal', density: 'compact', dark: 'black' },
				{ accent: 'violet', density: 'comfortable', text: 'large' }
			)
		).toEqual({ accent: 'teal', dark: 'black', density: 'comfortable', text: 'large' });
	});

	it('strips device keys when no device values are given', () => {
		expect(mergeAppearance({ text: 'large', motion: 'reduce' })).toEqual({ motion: 'reduce' });
	});
});
