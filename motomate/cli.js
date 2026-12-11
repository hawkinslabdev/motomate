#!/usr/bin/env node
import Database from 'better-sqlite3';
import { hash } from '@node-rs/argon2';
import { generateId } from 'lucia';
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

const EXIT = { OK: 0, ERROR: 1, USAGE: 2, DATABASE: 3, NOT_FOUND: 4, INTERRUPTED: 130 };
const ARGON2_OPTS = { memoryCost: 19456, timeCost: 2, outputLen: 32, parallelism: 1 };
const EMAIL_RE =
	/^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;
const PASSWORD_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const bold = (s) => (color ? `\x1b[1m${s}\x1b[22m` : s);
const dim = (s) => (color ? `\x1b[2m${s}\x1b[22m` : s);

class CliError extends Error {
	constructor(message, code = EXIT.ERROR) {
		super(message);
		this.code = code;
	}
}

const COMMANDS = {
	list: {
		usage: 'motomate user list [--json]',
		summary: 'List all accounts'
	},
	create: {
		usage: 'motomate user create <email> [--password-stdin] [--yes] [--dry-run] [--json]',
		summary: 'Create an account and print its password once'
	},
	'reset-password': {
		usage: 'motomate user reset-password <email> [--password-stdin] [--yes] [--dry-run] [--json]',
		summary: 'Set a new password and sign out all sessions'
	},
	'set-email': {
		usage: 'motomate user set-email <email> <new-email> [--yes] [--dry-run] [--json]',
		summary: 'Change the sign-in email of an account'
	},
	sessions: {
		usage: 'motomate user sessions <email> [--json]',
		summary: 'List active sessions of an account'
	},
	'revoke-sessions': {
		usage: 'motomate user revoke-sessions <email> [--yes] [--dry-run] [--json]',
		summary: 'Sign out all sessions of an account'
	}
};

const FLAGS = `Flags:
  -y, --yes             Skip the confirmation prompt
      --dry-run         Print the change and write nothing
      --password-stdin  Read the password from stdin (requires --yes)
      --json            Print machine-readable output
  -h, --help            Print help
  -v, --version         Print the version`;

function mainHelp() {
	const rows = Object.entries(COMMANDS).map(
		([name, c]) => `  ${`user ${name}`.padEnd(22)}${c.summary}`
	);
	return `Manage MotoMate accounts from the command line.

Usage:
  motomate <command> [arguments] [flags]

Commands:
${rows.join('\n')}
  help [command]        Print help for a command

${FLAGS}

Environment:
  DATABASE_URL          SQLite database path (default ./data/motomate.db)

Exit codes: 0 success, 1 error, 2 usage, 3 database, 4 user not found, 130 interrupted.`;
}

function commandHelp(name) {
	return `${COMMANDS[name].summary}.\n\nUsage:\n  ${COMMANDS[name].usage}\n\n${FLAGS}`;
}

function distance(a, b) {
	const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
	for (let j = 1; j <= b.length; j++) d[0][j] = j;
	for (let i = 1; i <= a.length; i++)
		for (let j = 1; j <= b.length; j++)
			d[i][j] = Math.min(
				d[i - 1][j] + 1,
				d[i][j - 1] + 1,
				d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
			);
	return d[a.length][b.length];
}

function unknownCommand(name) {
	const names = Object.keys(COMMANDS);
	const near =
		names.find((n) => n.startsWith(name) || n.includes(name)) ??
		names
			.map((n) => [n, distance(name, n)])
			.sort((x, y) => x[1] - y[1])
			.find(([, d]) => d <= 3)?.[0];
	const hint = near ? ` Did you mean 'user ${near}'?` : " Run 'motomate help' to see commands.";
	return new CliError(`'${name}' is not a command.${hint}`, EXIT.USAGE);
}

function normalizeEmail(raw, label = 'email') {
	if (!raw) throw new CliError(`Missing ${label}.`, EXIT.USAGE);
	const email = raw.trim().toLowerCase();
	if (!EMAIL_RE.test(email))
		throw new CliError(`'${raw}' is not a valid email address.`, EXIT.USAGE);
	return email;
}

function generatePassword() {
	const groups = Array.from({ length: 4 }, () =>
		Array.from({ length: 4 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join('')
	);
	return groups.join('-');
}

async function readPasswordFromStdin() {
	if (process.stdin.isTTY)
		throw new CliError('--password-stdin expects a piped password.', EXIT.USAGE);
	let data = '';
	for await (const chunk of process.stdin) data += chunk;
	const password = data.replace(/\r?\n$/, '');
	if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD)
		throw new CliError(
			`Password must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.`,
			EXIT.USAGE
		);
	return password;
}

async function confirm(question, opts) {
	if (opts.yes) return;
	if (!process.stdin.isTTY || opts['password-stdin'])
		throw new CliError(
			'Confirmation required. Rerun with --yes to apply without a prompt.',
			EXIT.USAGE
		);
	const rl = createInterface({ input: process.stdin, output: process.stderr });
	rl.on('SIGINT', () => {
		rl.close();
		process.stderr.write('\n');
		process.exit(EXIT.INTERRUPTED);
	});
	const answer = await rl.question(`${question} [y/N] `);
	rl.close();
	if (!/^y(es)?$/i.test(answer.trim())) throw new CliError('Aborted. Nothing changed.', EXIT.ERROR);
}

function openDatabase() {
	const path = resolve(process.env.DATABASE_URL ?? './data/motomate.db');
	if (!existsSync(path))
		throw new CliError(
			`DATABASE_URL points to ${path}, which does not exist. Check the volume mount or start the server once.`,
			EXIT.DATABASE
		);
	let db;
	try {
		db = new Database(path, { fileMustExist: true });
		db.pragma('busy_timeout = 5000');
		db.pragma('foreign_keys = ON');
	} catch (err) {
		throw new CliError(`Cannot open ${path}: ${err.message}`, EXIT.DATABASE);
	}
	const journal = join(import.meta.dirname, 'drizzle', 'meta', '_journal.json');
	if (existsSync(journal)) {
		const expected = JSON.parse(readFileSync(journal, 'utf8')).entries.length;
		const applied = db
			.prepare(
				"SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'"
			)
			.get().n
			? db.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get().n
			: 0;
		if (applied < expected)
			throw new CliError(
				`Database schema is outdated (${applied} of ${expected} migrations). Start the server once to migrate.`,
				EXIT.DATABASE
			);
	}
	return db;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function findUser(db, email) {
	const user = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email);
	if (!user)
		throw new CliError(
			`No user with email ${email}. Run 'motomate user list' to see accounts.`,
			EXIT.NOT_FOUND
		);
	return user;
}

function activeSessionCount(db, userId) {
	return db
		.prepare('SELECT count(*) AS n FROM sessions WHERE user_id = ? AND expires_at > ?')
		.get(userId, nowSeconds()).n;
}

function audit(message) {
	process.stderr.write(`[motomate] ${message} by cli\n`);
}

function table(rows, columns) {
	if (rows.length === 0) return dim('No rows.');
	const widths = columns.map(([key, label]) =>
		Math.max(label.length, ...rows.map((r) => String(r[key]).length))
	);
	const line = (cells) =>
		cells
			.map((c, i) => String(c).padEnd(widths[i]))
			.join('  ')
			.trimEnd();
	return [
		bold(line(columns.map(([, l]) => l))),
		...rows.map((r) => line(columns.map(([k]) => r[k])))
	].join('\n');
}

function print(opts, json, text) {
	process.stdout.write((opts.json ? JSON.stringify(json, null, 2) : text) + '\n');
}

function printPassword(opts, data, password, verb) {
	print(
		opts,
		{ ...data, password },
		`\n  ${verb} password:  ${bold(password)}\n\nShown once. Sign in and change it under Settings, Account.`
	);
}

const actions = {
	list(db, _args, opts) {
		const rows = db
			.prepare(
				`SELECT u.email, u.created_at, u.onboarding_done, u.password_hash IS NOT NULL AS has_password,
					(SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS sessions
				FROM users u ORDER BY u.created_at`
			)
			.all(nowSeconds())
			.map((r) => ({
				email: r.email,
				created: r.created_at.slice(0, 10),
				onboarded: Boolean(r.onboarding_done),
				password: Boolean(r.has_password),
				sessions: r.sessions
			}));
		const yn = (b) => (b ? 'yes' : 'no');
		print(
			opts,
			rows,
			table(
				rows.map((r) => ({ ...r, onboarded: yn(r.onboarded), password: yn(r.password) })),
				[
					['email', 'EMAIL'],
					['created', 'CREATED'],
					['onboarded', 'ONBOARDED'],
					['password', 'PASSWORD'],
					['sessions', 'SESSIONS']
				]
			)
		);
	},

	async create(db, [rawEmail], opts) {
		const email = normalizeEmail(rawEmail);
		if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
			throw new CliError(`An account with email ${email} already exists.`, EXIT.ERROR);
		if (opts['dry-run'])
			return print(opts, { email, dryRun: true }, `Would create an account for ${email}.`);
		const password = opts['password-stdin'] ? await readPasswordFromStdin() : generatePassword();
		await confirm(`Create an account for ${email}?`, opts);
		const settings = {
			theme: 'system',
			currency: 'EUR',
			odometer_unit: 'km',
			locale: 'en',
			avatar_seed: generateId(21)
		};
		db.prepare('INSERT INTO users (id, email, password_hash, settings) VALUES (?, ?, ?, ?)').run(
			generateId(21),
			email,
			await hash(password, ARGON2_OPTS),
			JSON.stringify(settings)
		);
		audit(`account created for ${email}`);
		if (opts['password-stdin']) return print(opts, { email }, `Created an account for ${email}.`);
		printPassword(opts, { email }, password, 'Initial');
	},

	async 'reset-password'(db, [rawEmail], opts) {
		const user = findUser(db, normalizeEmail(rawEmail));
		const count = activeSessionCount(db, user.id);
		const summary = `reset the password for ${user.email} and sign out ${count} session${count === 1 ? '' : 's'}`;
		if (opts['dry-run'])
			return print(opts, { email: user.email, sessions: count, dryRun: true }, `Would ${summary}.`);
		const password = opts['password-stdin'] ? await readPasswordFromStdin() : generatePassword();
		await confirm(`${summary[0].toUpperCase()}${summary.slice(1)}?`, opts);
		const passwordHash = await hash(password, ARGON2_OPTS);
		db.transaction(() => {
			db.prepare(
				"UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?"
			).run(passwordHash, user.id);
			db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
			db.prepare('DELETE FROM magic_link_tokens WHERE user_id = ?').run(user.id);
		})();
		audit(`password reset for ${user.email}`);
		if (opts['password-stdin'])
			return print(
				opts,
				{ email: user.email, sessionsRevoked: count },
				`Password reset for ${user.email}.`
			);
		printPassword(opts, { email: user.email, sessionsRevoked: count }, password, 'New');
	},

	async 'set-email'(db, [rawEmail, rawNew], opts) {
		const user = findUser(db, normalizeEmail(rawEmail));
		const next = normalizeEmail(rawNew, 'new email');
		if (next === user.email)
			throw new CliError(`${user.email} already uses that email.`, EXIT.USAGE);
		if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(next))
			throw new CliError(`An account with email ${next} already exists.`, EXIT.ERROR);
		const summary = `change the sign-in email of ${user.email} to ${next}`;
		if (opts['dry-run'])
			return print(opts, { email: user.email, newEmail: next, dryRun: true }, `Would ${summary}.`);
		await confirm(`${summary[0].toUpperCase()}${summary.slice(1)}?`, opts);
		db.transaction(() => {
			db.prepare("UPDATE users SET email = ?, updated_at = datetime('now') WHERE id = ?").run(
				next,
				user.id
			);
			db.prepare('DELETE FROM magic_link_tokens WHERE user_id = ?').run(user.id);
		})();
		audit(`email changed from ${user.email} to ${next}`);
		print(opts, { email: next, previousEmail: user.email }, `Sign-in email changed to ${next}.`);
	},

	sessions(db, [rawEmail], opts) {
		const user = findUser(db, normalizeEmail(rawEmail));
		const rows = db
			.prepare(
				'SELECT expires_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY expires_at'
			)
			.all(user.id, nowSeconds())
			.map((r, i) => ({
				session: i + 1,
				expires: new Date(r.expires_at * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
			}));
		print(
			opts,
			rows,
			table(rows, [
				['session', '#'],
				['expires', 'EXPIRES']
			])
		);
	},

	async 'revoke-sessions'(db, [rawEmail], opts) {
		const user = findUser(db, normalizeEmail(rawEmail));
		const count = activeSessionCount(db, user.id);
		const summary = `sign out ${count} session${count === 1 ? '' : 's'} of ${user.email}`;
		if (opts['dry-run'])
			return print(opts, { email: user.email, sessions: count, dryRun: true }, `Would ${summary}.`);
		if (count === 0)
			return print(
				opts,
				{ email: user.email, sessionsRevoked: 0 },
				`${user.email} has no active sessions.`
			);
		await confirm(`${summary[0].toUpperCase()}${summary.slice(1)}?`, opts);
		db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
		audit(`${count} sessions revoked for ${user.email}`);
		print(
			opts,
			{ email: user.email, sessionsRevoked: count },
			`Signed out ${count} session${count === 1 ? '' : 's'} of ${user.email}.`
		);
	}
};

const ARITY = {
	list: 0,
	create: 1,
	'reset-password': 1,
	'set-email': 2,
	sessions: 1,
	'revoke-sessions': 1
};

async function main(argv) {
	let parsed;
	try {
		parsed = parseArgs({
			args: argv,
			allowPositionals: true,
			options: {
				yes: { type: 'boolean', short: 'y' },
				'dry-run': { type: 'boolean' },
				'password-stdin': { type: 'boolean' },
				json: { type: 'boolean' },
				help: { type: 'boolean', short: 'h' },
				version: { type: 'boolean', short: 'v' }
			}
		});
	} catch (err) {
		throw new CliError(`${err.message.split('.')[0]}. Run 'motomate help' for usage.`, EXIT.USAGE);
	}
	const { values: opts, positionals } = parsed;
	if (opts.version)
		return print(
			opts,
			{ version: process.env.MOTOMATE_VERSION ?? 'dev' },
			process.env.MOTOMATE_VERSION ?? 'dev'
		);

	let [group, name, ...args] = positionals;
	if (group === 'help') {
		const topic = name === 'user' ? args[0] : name;
		if (!topic) return console.log(mainHelp());
		if (!COMMANDS[topic]) throw unknownCommand(topic);
		return console.log(commandHelp(topic));
	}
	if (!group) {
		console.log(mainHelp());
		return opts.help ? undefined : EXIT.USAGE;
	}
	if (group !== 'user') {
		if (COMMANDS[group]) [name, ...args] = [group, name, ...args].filter((x) => x !== undefined);
		else throw unknownCommand(group);
	}
	if (!name) {
		console.log(mainHelp());
		return opts.help ? undefined : EXIT.USAGE;
	}
	if (!COMMANDS[name]) throw unknownCommand(name);
	if (opts.help) return console.log(commandHelp(name));
	if (args.length > ARITY[name])
		throw new CliError(`Too many arguments.\n\nUsage:\n  ${COMMANDS[name].usage}`, EXIT.USAGE);
	if (args.length < ARITY[name])
		throw new CliError(`Missing argument.\n\nUsage:\n  ${COMMANDS[name].usage}`, EXIT.USAGE);
	if (opts['password-stdin'] && !['create', 'reset-password'].includes(name))
		throw new CliError(`--password-stdin only applies to create and reset-password.`, EXIT.USAGE);

	const db = openDatabase();
	try {
		await actions[name](db, args, opts);
	} catch (err) {
		if (err?.code === 'SQLITE_BUSY')
			throw new CliError('Database is busy. Retry, or stop the server.', EXIT.DATABASE);
		throw err;
	} finally {
		db.close();
	}
}

process.on('SIGINT', () => process.exit(EXIT.INTERRUPTED));

main(process.argv.slice(2))
	.then((code) => process.exit(code ?? EXIT.OK))
	.catch((err) => {
		if (err instanceof CliError) {
			process.stderr.write(`motomate: ${err.message}\n`);
			process.exit(err.code);
		}
		process.stderr.write(`motomate: unexpected error: ${err?.stack ?? err}\n`);
		process.exit(EXIT.ERROR);
	});
