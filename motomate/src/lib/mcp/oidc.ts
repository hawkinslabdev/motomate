import crypto from 'node:crypto';
import { assertHttpsIssuer, discoverOidc, getOidcConfig } from '#lib/auth/oidc.js';

type Jwk = JsonWebKey & { kid?: string };
type Claims = {
	iss?: unknown;
	sub?: unknown;
	aud?: unknown;
	azp?: unknown;
	exp?: unknown;
	nbf?: unknown;
	nonce?: unknown;
	typ?: unknown;
	scope?: unknown;
	scp?: unknown;
};

const HASHES: Record<string, string> = {
	RS256: 'sha256',
	RS384: 'sha384',
	RS512: 'sha512',
	PS256: 'sha256',
	PS384: 'sha384',
	PS512: 'sha512',
	ES256: 'sha256',
	ES384: 'sha384',
	ES512: 'sha512'
};
const JWKS_TTL = 60 * 60_000;
const JWKS_MIN_REFRESH = 60_000;
const SKEW_S = 60;

let jwks: { uri: string; at: number; keys: Jwk[] } | null = null;

async function loadKeys(uri: string, force = false): Promise<Jwk[]> {
	const age = jwks?.uri === uri ? Date.now() - jwks.at : Infinity;
	if (age < (force ? JWKS_MIN_REFRESH : JWKS_TTL)) return jwks!.keys;
	assertHttpsIssuer(uri);
	const res = await fetch(uri);
	if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
	const body = (await res.json()) as { keys?: Jwk[] };
	jwks = { uri, at: Date.now(), keys: body.keys ?? [] };
	return jwks.keys;
}

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

export function allowedAudiences(clientId: string, resource: string): string[] {
	const configured = process.env.MCP_OIDC_AUDIENCE?.split(',')
		.map((a) => a.trim())
		.filter(Boolean);
	return configured?.length ? configured : [clientId, resource];
}

/** Verifies a JWT access token from OIDC_ISSUER and returns its subject. */
export async function verifyAccessToken(token: string, resource: string): Promise<string | null> {
	const config = getOidcConfig();
	if (!config) return null;
	const parts = token.split('.');
	if (parts.length !== 3) return null;
	let header: { alg?: string; kid?: string };
	let claims: Claims;
	try {
		header = decode(parts[0]);
		claims = decode(parts[1]);
	} catch {
		return null;
	}
	const hash = header.alg ? HASHES[header.alg] : undefined;
	if (!hash) return null;

	const discovery = await discoverOidc(config.issuer);
	if (!discovery.jwks_uri) return null;
	const match = (keys: Jwk[]) => keys.find((k) => (header.kid ? k.kid === header.kid : true));
	const jwk =
		match(await loadKeys(discovery.jwks_uri)) ?? match(await loadKeys(discovery.jwks_uri, true));
	if (!jwk) return null;

	try {
		const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
		const alg = header.alg!;
		const verifyKey = alg.startsWith('PS')
			? {
					key,
					padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
					saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST
				}
			: alg.startsWith('ES')
				? { key, dsaEncoding: 'ieee-p1363' as const }
				: key;
		const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
		if (!crypto.verify(hash, signed, verifyKey, Buffer.from(parts[2], 'base64url'))) return null;
	} catch {
		return null;
	}

	const now = Date.now() / 1000;
	if (typeof claims.exp !== 'number' || claims.exp < now - SKEW_S) return null;
	if (typeof claims.nbf === 'number' && claims.nbf > now + SKEW_S) return null;
	if (typeof claims.iss !== 'string' || claims.iss.replace(/\/$/, '') !== config.issuer)
		return null;
	const allowed = allowedAudiences(config.clientId, resource);
	const audiences = [claims.aud].flat().filter((a): a is string => typeof a === 'string');
	const azp = typeof claims.azp === 'string' ? claims.azp : undefined;
	if (!audiences.some((a) => allowed.includes(a)) && !(azp && allowed.includes(azp))) return null;
	// ID tokens share the client audience; access tokens carry scope, ID tokens do not
	if (claims.nonce !== undefined || claims.typ === 'ID') return null;
	if (claims.scope === undefined && claims.scp === undefined) return null;
	if (typeof claims.sub !== 'string' || !claims.sub) return null;
	return claims.sub;
}
