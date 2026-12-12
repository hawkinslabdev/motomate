export const APPEARANCE_OPTIONS = {
	dark: ['dim', 'black'],
	text: ['normal', 'large'],
	accent: ['blue', 'teal', 'violet', 'graphite'],
	density: ['comfortable', 'compact'],
	motion: ['system', 'reduce']
} as const;

export type AppearanceKey = keyof typeof APPEARANCE_OPTIONS;
export type Appearance = { [K in AppearanceKey]?: (typeof APPEARANCE_OPTIONS)[K][number] };

const KEYS = Object.keys(APPEARANCE_OPTIONS) as AppearanceKey[];

export function parseAppearance(raw: unknown): Appearance {
	let value = raw;
	if (typeof value === 'string') {
		try {
			value = JSON.parse(value);
		} catch {
			return {};
		}
	}
	if (!value || typeof value !== 'object') return {};
	const out: Record<string, string> = {};
	for (const key of KEYS) {
		const v = (value as Record<string, unknown>)[key];
		if ((APPEARANCE_OPTIONS[key] as readonly unknown[]).includes(v)) out[key] = v as string;
	}
	return out as Appearance;
}

export const DEVICE_KEYS: readonly AppearanceKey[] = ['text', 'density'];

export function mergeAppearance(account: Appearance = {}, device: Appearance = {}): Appearance {
	const out: Record<string, string> = {};
	for (const key of KEYS) {
		const value = DEVICE_KEYS.includes(key) ? device[key] : account[key];
		if (value) out[key] = value;
	}
	return out as Appearance;
}

export function appearanceAttrs(appearance: Appearance): string {
	return KEYS.filter((k) => appearance[k])
		.map((k) => `data-${k}="${appearance[k]}" `)
		.join('');
}

export function applyAppearance(appearance: Appearance) {
	const root = document.documentElement;
	for (const key of KEYS) {
		if (appearance[key]) root.dataset[key] = appearance[key];
		else delete root.dataset[key];
	}
	const json = JSON.stringify(appearance);
	localStorage.setItem('appearance', json);
	document.cookie = `appearance=${encodeURIComponent(json)}; path=/; max-age=31536000; SameSite=Lax`;
}

export function readStoredAppearance(): Appearance {
	return parseAppearance(localStorage.getItem('appearance'));
}

export function prefersReducedMotion(): boolean {
	return (
		document.documentElement.dataset.motion === 'reduce' ||
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}
