import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { verify } from '@node-rs/argon2';

let dir: string;
let dbPath: string;

function seed(args: string[] = [], env: Record<string, string> = {}) {
	const res = spawnSync(process.execPath, ['scripts/seed-dev.js', ...args], {
		env: {
			...process.env,
			NODE_ENV: 'development',
			DATABASE_URL: dbPath,
			STORAGE_LOCAL_PATH: join(dir, 'uploads'),
			...env
		},
		encoding: 'utf8'
	});
	return { code: res.status, out: res.stdout, err: res.stderr };
}

function count(sql: string, ...params: unknown[]) {
	const d = new Database(dbPath);
	const { n } = d.prepare(sql).get(...params) as { n: number };
	d.close();
	return n;
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'motomate-seed-'));
	dbPath = join(dir, 'motomate.db');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('db:seed-dev', () => {
	it('seeds three vehicles with history on an empty database', async () => {
		const res = seed();
		expect(res.code, res.err).toBe(0);

		const d = new Database(dbPath);
		const user = d
			.prepare('SELECT id, password_hash FROM users WHERE email = ?')
			.get('admin@local.host') as { id: string; password_hash: string };
		expect(await verify(user.password_hash, 'motomate-dev-password')).toBe(true);
		const statuses = d
			.prepare(
				`SELECT DISTINCT t.status AS s FROM active_trackers t JOIN vehicles v ON v.id = t.vehicle_id WHERE v.user_id = ?`
			)
			.all(user.id)
			.map((r) => (r as { s: string }).s);
		const range = d
			.prepare('SELECT min(performed_at) AS a, max(performed_at) AS b FROM service_logs')
			.get() as { a: string; b: string };
		const keys = d.prepare('SELECT storage_key AS k FROM documents').all() as { k: string }[];
		d.close();

		expect(count('SELECT count(*) AS n FROM vehicles')).toBe(3);
		expect(count('SELECT count(*) AS n FROM service_logs')).toBeGreaterThan(30);
		expect(count('SELECT count(*) AS n FROM travels')).toBe(3);
		expect(
			count("SELECT count(*) AS n FROM finance_transactions WHERE category = 'fuel'")
		).toBeGreaterThan(50);
		expect(statuses).toEqual(expect.arrayContaining(['ok', 'due', 'overdue']));
		expect(range.a >= '2023-01-01' && range.b <= new Date().toISOString().slice(0, 10)).toBe(true);
		expect(count('SELECT count(*) AS n FROM workflow_rules')).toBe(5);
		for (const { k } of keys) expect(existsSync(join(dir, 'uploads', k))).toBe(true);
	});

	it('does nothing when the account exists', () => {
		expect(seed().code).toBe(0);
		const res = seed();
		expect(res.code).toBe(0);
		expect(res.out).toContain('already has vehicles');
		expect(count('SELECT count(*) AS n FROM vehicles')).toBe(3);
	});

	it('refuses a database with other accounts unless forced', () => {
		seed();
		const d = new Database(dbPath);
		d.prepare("DELETE FROM users WHERE email = 'admin@local.host'").run();
		d.prepare("INSERT INTO users (id, email) VALUES ('real', 'rider@example.com')").run();
		d.close();

		const res = seed();
		expect(res.code).toBe(1);
		expect(res.err).toContain('other account');
		expect(count('SELECT count(*) AS n FROM users')).toBe(1);
		expect(seed(['--force']).code).toBe(0);
	});

	it('seeds an existing account without vehicles and keeps its password', () => {
		seed();
		const d = new Database(dbPath);
		d.prepare(
			"INSERT INTO users (id, email, password_hash) VALUES ('rider', 'rider@example.com', 'keep')"
		).run();
		d.close();

		expect(seed(['--email', 'rider@example.com']).code).toBe(0);
		expect(count("SELECT count(*) AS n FROM vehicles WHERE user_id = 'rider'")).toBe(3);
		expect(
			count(
				"SELECT count(*) AS n FROM users WHERE id = 'rider' AND password_hash = 'keep' AND onboarding_done = 1"
			)
		).toBe(1);
		expect(seed(['--email', 'rider@example.com']).out).toContain('already has vehicles');
	});

	it('refuses NODE_ENV=production', () => {
		const res = seed([], { NODE_ENV: 'production' });
		expect(res.code).toBe(1);
		expect(existsSync(dbPath)).toBe(false);
	});
});
