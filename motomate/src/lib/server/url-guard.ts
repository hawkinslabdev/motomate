import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net, { type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';

// Link-local only; private and loopback stay reachable since homelab webhooks legitimatly target the LAN
const LINK_LOCAL = new net.BlockList();
LINK_LOCAL.addSubnet('169.254.0.0', 16, 'ipv4');
LINK_LOCAL.addSubnet('::ffff:169.254.0.0', 112, 'ipv6');
LINK_LOCAL.addSubnet('fe80::', 10, 'ipv6');
LINK_LOCAL.addAddress('fd00:ec2::254', 'ipv6');

const LINK_LOCAL_ERROR = 'URL resolves to a link-local address';

function isLinkLocal(address: string): boolean {
	return LINK_LOCAL.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

// Rejects link-local addresses at socket connect. Blocks DNS rebinding after assertSafeUrl.
export const guardedLookup: LookupFunction = (hostname, options, callback) => {
	dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
		if (err) return callback(err, '', 0);
		if (addresses.some((a) => isLinkLocal(a.address))) {
			return callback(new Error(LINK_LOCAL_ERROR), '', 0);
		}
		if (options.all)
			return (callback as (e: null, a: dns.LookupAddress[]) => void)(null, addresses);
		callback(null, addresses[0].address, addresses[0].family);
	});
};

export async function assertSafeUrl(raw: string): Promise<URL> {
	const url = new URL(raw);
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new Error('URL must use http or https');
	}
	// An IP literal resolves to itself; strip the brackets URL keeps on IPv6 since lookup reject them
	const addresses = await dns.promises.lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true });
	if (addresses.some((a) => isLinkLocal(a.address))) {
		throw new Error(LINK_LOCAL_ERROR);
	}
	return url;
}

export const guardedHttpAgent = new http.Agent({ keepAlive: true, lookup: guardedLookup });
export const guardedHttpsAgent = new https.Agent({ keepAlive: true, lookup: guardedLookup });

const NULL_BODY_STATUS = new Set([101, 103, 204, 205, 304]);

// fetch for user-supplied URLs. Never follows redirects. Checks the address at connect time.
export async function safeFetch(raw: string, init: RequestInit = {}): Promise<Response> {
	const url = await assertSafeUrl(raw);
	const request = new Request(url, { ...init, redirect: 'manual' });
	const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined;
	const https_ = url.protocol === 'https:';

	return new Promise((resolve, reject) => {
		const req = (https_ ? https : http).request(
			url,
			{
				method: request.method,
				headers: Object.fromEntries(request.headers),
				agent: https_ ? guardedHttpsAgent : guardedHttpAgent,
				signal: init.signal ?? undefined
			},
			(res) => {
				const headers = new Headers();
				for (const [name, value] of Object.entries(res.headers)) {
					for (const v of [value ?? []].flat()) headers.append(name, v);
				}
				const status = res.statusCode ?? 502;
				const stream = NULL_BODY_STATUS.has(status)
					? (res.resume(), null)
					: (Readable.toWeb(res) as ReadableStream<Uint8Array>);
				resolve(new Response(stream, { status, statusText: res.statusMessage, headers }));
			}
		);
		req.on('error', reject);
		req.end(body);
	});
}
