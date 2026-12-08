import { describe, it, expect, vi, afterEach } from 'vitest';
import dns from 'node:dns';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { assertSafeUrl, guardedLookup, safeFetch } from '#lib/server/url-guard.js';

afterEach(() => vi.restoreAllMocks());

// IP literals only, so nothing here touches the network.
describe('assertSafeUrl', () => {
	it.each(['file:///etc/passwd', 'gopher://127.0.0.1:70/', 'ftp://example.test/x'])(
		'rejects %s',
		async (url) => {
			await expect(assertSafeUrl(url)).rejects.toThrow('http or https');
		}
	);

	it('rejects the cloud metadata address', async () => {
		await expect(assertSafeUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
			'link-local'
		);
	});

	it('rejects IPv6 link-local', async () => {
		await expect(assertSafeUrl('http://[fe80::1]/')).rejects.toThrow('link-local');
	});

	it('rejects the metadata address written as IPv4-mapped IPv6', async () => {
		await expect(assertSafeUrl('http://[::ffff:169.254.169.254]/')).rejects.toThrow('link-local');
	});

	// The homelab case: blocking these would break existing webhook and paperless configs.
	it.each([
		'http://192.168.1.50:8123/api/webhook/abc',
		'http://10.0.0.5/',
		'http://172.16.4.4:8000/',
		'http://127.0.0.1:8000/',
		'https://8.8.8.8/'
	])('allows %s', async (url) => {
		await expect(assertSafeUrl(url)).resolves.toBeInstanceOf(URL);
	});
});

describe('guardedLookup', () => {
	it('rejects a hostname that resolves to link-local at connect time', async () => {
		vi.spyOn(dns, 'lookup').mockImplementation(((
			_h: string,
			_o: unknown,
			cb: (e: null, a: dns.LookupAddress[]) => void
		) => cb(null, [{ address: '169.254.169.254', family: 4 }])) as never);
		const err = await new Promise((resolve) => guardedLookup('rebind.test', {}, resolve));
		expect(String(err)).toContain('link-local');
	});

	it('returns other addresses', async () => {
		vi.spyOn(dns, 'lookup').mockImplementation(((
			_h: string,
			_o: unknown,
			cb: (e: null, a: dns.LookupAddress[]) => void
		) => cb(null, [{ address: '192.168.1.5', family: 4 }])) as never);
		const address = await new Promise((resolve) =>
			guardedLookup('nas.test', {}, (_e, a) => resolve(a))
		);
		expect(address).toBe('192.168.1.5');
	});
});

describe('safeFetch', () => {
	it('sends the request and does not follow redirects', async () => {
		const server = http.createServer((req, res) => {
			let body = '';
			req.on('data', (c) => (body += c));
			req.on('end', () => {
				res.writeHead(302, {
					location: 'http://169.254.169.254/',
					'x-echo': `${req.method} ${body}`
				});
				res.end('moved');
			});
		});
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
		const { port } = server.address() as AddressInfo;
		try {
			const res = await safeFetch(`http://127.0.0.1:${port}/hook`, { method: 'POST', body: 'hi' });
			expect(res.status).toBe(302);
			expect(res.ok).toBe(false);
			expect(res.headers.get('x-echo')).toBe('POST hi');
			expect(await res.text()).toBe('moved');
		} finally {
			server.close();
		}
	});
});
