import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { verify } from '@node-rs/argon2';
import { runMigrations } from '../../migrate.js';

let dir: string;
let dbPath: string;

function cli(args: string[], input?: string) {
	const res = spawnSync(process.execPath, ['cli.js', ...args], {
		env: { ...process.env, DATABASE_URL: dbPath, NO_COLOR: '1' },
		input: input ?? '',
		encoding: 'utf8'
	});
	return { code: res.status, out: res.stdout, err: res.stderr };
}

function db() {
	return new Database(dbPath);
}

function addSessions(email: string, n: number) {
	const d = db();
	const { id } = d.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string };
	const exp = Math.floor(Date.now() / 1000) + 3600;
	for (let i = 0; i < n; i++)
		d.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(
			`${email}-${i}`,
			id,
			exp
		);
	d.close();
}

function sessionCount(email: string) {
	const d = db();
	const { n } = d
		.prepare(
			'SELECT count(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = ?'
		)
		.get(email) as { n: number };
	d.close();
	return n;
}

function passwordHash(email: string) {
	const d = db();
	const row = d.prepare('SELECT password_hash FROM users WHERE email = ?').get(email) as
		{ password_hash: string } | undefined;
	d.close();
	return row?.password_hash;
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'motomate-cli-'));
	dbPath = join(dir, 'test.db');
	const previous = process.env.DATABASE_URL;
	process.env.DATABASE_URL = dbPath;
	runMigrations({ logger: () => {} });
	process.env.DATABASE_URL = previous;
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('motomate cli', () => {
	it('creates an account from a piped password', async () => {
		const res = cli(
			['user', 'create', 'Rider@Example.com', '--password-stdin', '--yes'],
			'secret-pass-1\n'
		);
		expect(res.code).toBe(0);
		expect(await verify(passwordHash('rider@example.com')!, 'secret-pass-1')).toBe(true);
	});

	it('refuses changes without a terminal or --yes', () => {
		const res = cli(['user', 'create', 'rider@example.com']);
		expect(res.code).toBe(2);
		expect(passwordHash('rider@example.com')).toBeUndefined();
	});

	it('rejects a piped password below the minimum length', () => {
		const res = cli(
			['user', 'create', 'rider@example.com', '--password-stdin', '--yes'],
			'short\n'
		);
		expect(res.code).toBe(2);
		expect(passwordHash('rider@example.com')).toBeUndefined();
	});

	it('resets a password, prints it once and revokes sessions', async () => {
		cli(['user', 'create', 'rider@example.com', '--password-stdin', '--yes'], 'old-password-1\n');
		addSessions('rider@example.com', 3);
		const res = cli(['user', 'reset-password', 'rider@example.com', '--yes', '--json']);
		expect(res.code).toBe(0);
		const { password, sessionsRevoked } = JSON.parse(res.out);
		expect(sessionsRevoked).toBe(3);
		expect(sessionCount('rider@example.com')).toBe(0);
		expect(await verify(passwordHash('rider@example.com')!, password)).toBe(true);
	});

	it('writes nothing on --dry-run', () => {
		cli(['user', 'create', 'rider@example.com', '--password-stdin', '--yes'], 'old-password-1\n');
		addSessions('rider@example.com', 2);
		const before = passwordHash('rider@example.com');
		expect(cli(['user', 'reset-password', 'rider@example.com', '--dry-run']).code).toBe(0);
		expect(passwordHash('rider@example.com')).toBe(before);
		expect(sessionCount('rider@example.com')).toBe(2);
	});

	it('changes the sign-in email and refuses a taken one', () => {
		cli(['user', 'create', 'a@example.com', '--password-stdin', '--yes'], 'password-a-1\n');
		cli(['user', 'create', 'b@example.com', '--password-stdin', '--yes'], 'password-b-1\n');
		expect(cli(['user', 'set-email', 'a@example.com', 'b@example.com', '--yes']).code).toBe(1);
		expect(cli(['user', 'set-email', 'a@example.com', 'C@Example.com', '--yes']).code).toBe(0);
		expect(passwordHash('c@example.com')).toBeDefined();
		expect(passwordHash('a@example.com')).toBeUndefined();
	});

	it('binds input as data: quotes in emails do not change the query', () => {
		cli(['user', 'create', "o'brien@example.com", '--password-stdin', '--yes'], 'password-o-1\n');
		cli(['user', 'create', 'other@example.com', '--password-stdin', '--yes'], 'password-x-1\n');
		addSessions('other@example.com', 2);
		expect(cli(['user', 'revoke-sessions', "o'brien@example.com", '--yes']).code).toBe(0);
		expect(cli(['user', 'revoke-sessions', "x' OR '1'='1@example.com", '--yes']).code).toBe(2);
		expect(sessionCount('other@example.com')).toBe(2);
		expect(passwordHash("o'brien@example.com")).toBeDefined();
	});

	it('returns usage, not-found and database exit codes', () => {
		expect(cli(['user', 'rest-password', 'a@example.com']).code).toBe(2);
		expect(cli(['user', 'sessions', 'nobody@example.com']).code).toBe(4);
		const d = db();
		d.prepare(
			'DELETE FROM __drizzle_migrations WHERE rowid = (SELECT max(rowid) FROM __drizzle_migrations)'
		).run();
		d.close();
		expect(cli(['user', 'list']).code).toBe(3);
		dbPath = join(dir, 'missing.db');
		expect(cli(['user', 'list']).code).toBe(3);
	});
});
