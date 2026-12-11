export const SESSION_DAYS = [1, 7, 30, 90] as const;

// Marks a login without "remember me" so sliding expiry keeps the cookie browser-scoped
export const SESSION_SCOPE_COOKIE = 'session_scope';

const DAY_MS = 24 * 60 * 60 * 1000;

// Returns the new expiry when the session should slide to `days`, or null to leave it
export function slidingSessionExpiry(expiresAt: Date, days: number, now = Date.now()): Date | null {
	const window = days * DAY_MS;
	const remaining = expiresAt.getTime() - now;
	if (remaining > window || remaining < window / 2) return new Date(now + window);
	return null;
}
