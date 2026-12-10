import type { HandleClientError } from '@sveltejs/kit/hooks';

export const handleError: HandleClientError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	const errorId = Math.random().toString(36).slice(2, 10);
	console.error(
		`[MotoMate] Error ${errorId} on ${event.route.id ?? event.url.pathname} (500)`,
		error instanceof Error ? (error.stack ?? error.message) : error
	);
	return { errorId };
};
