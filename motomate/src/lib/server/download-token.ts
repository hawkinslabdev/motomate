import { createSignedToken, verifySignedToken } from './signed-token.js';

const TTL_MS = 15 * 60 * 1000;
const PURPOSE = 'download';

interface TokenPayload {
	uid: string;
	fmt: 'json' | 'zip';
	exp: number;
}

export function createDownloadToken(userId: string, format: 'json' | 'zip'): string {
	return createSignedToken(PURPOSE, { uid: userId, fmt: format }, TTL_MS);
}

export function verifyDownloadToken(token: string): TokenPayload | null {
	const data = verifySignedToken<TokenPayload>(PURPOSE, token);
	return data && (data.fmt === 'json' || data.fmt === 'zip') ? data : null;
}

export function tokenExpiresAt(token: string): string | null {
	const dot = token.lastIndexOf('.');
	if (dot === -1) return null;
	try {
		const data = JSON.parse(
			Buffer.from(token.slice(0, dot), 'base64url').toString()
		) as TokenPayload;
		return new Date(data.exp).toISOString();
	} catch {
		return null;
	}
}
