import { createHmac, timingSafeEqual } from 'node:crypto';
import { AUTH_SECRET } from '$app/env/private';

type Signed = { exp: number };

function sign(purpose: string, encoded: string): string {
	return createHmac('sha256', AUTH_SECRET!)
		.update(`${purpose}.${encoded}`)
		.digest('hex')
		.slice(0, 32);
}

// The purpose is part of the signature: a token for one purpose fails verification for another.
export function createSignedToken<T extends object>(
	purpose: string,
	data: T,
	ttlMs: number
): string {
	const encoded = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + ttlMs })).toString(
		'base64url'
	);
	return `${encoded}.${sign(purpose, encoded)}`;
}

export function verifySignedToken<T extends object>(
	purpose: string,
	token: string
): (T & Signed) | null {
	const dot = token.lastIndexOf('.');
	if (dot === -1) return null;
	const encoded = token.slice(0, dot);
	const sig = Buffer.from(token.slice(dot + 1));
	const expected = Buffer.from(sign(purpose, encoded));
	if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
	try {
		const data = JSON.parse(Buffer.from(encoded, 'base64url').toString()) as T & Signed;
		if (typeof data.exp !== 'number' || Date.now() > data.exp) return null;
		return data;
	} catch {
		return null;
	}
}
