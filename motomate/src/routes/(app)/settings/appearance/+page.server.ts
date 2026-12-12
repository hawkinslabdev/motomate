import type { PageServerLoad } from './$types';
import { mergeAppearance, parseAppearance } from '#lib/utils/appearance.js';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	const settings = locals.user!.settings;
	const cookieTheme = cookies.get('theme');
	const theme: 'light' | 'dark' | 'system' =
		settings.theme !== 'system'
			? settings.theme
			: cookieTheme === 'light' || cookieTheme === 'dark'
				? cookieTheme
				: 'system';
	return {
		theme,
		appearance: mergeAppearance(settings.appearance, parseAppearance(cookies.get('appearance')))
	};
};
