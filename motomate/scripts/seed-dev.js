#!/usr/bin/env node
import Database from 'better-sqlite3';
import { hash } from '@node-rs/argon2';
import { generateId } from 'lucia';
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runMigrations } from '../migrate.js';

const EMAIL = 'admin@local.host';
const PASSWORD = 'motomate-dev-password';
const END = '2026-12-10';
const ASSETS = join(import.meta.dirname, '..', 'static', 'demo-assets');
const ARGON2_OPTS = { memoryCost: 19456, timeCost: 2, outputLen: 32, parallelism: 1 };
const SEASON = [0.15, 0.25, 0.6, 0.95, 1.25, 1.35, 1.45, 1.3, 1.05, 0.7, 0.35, 0.15];

const VEHICLES = [
	{
		type: 'motorcycle',
		name: 'CB500F',
		make: 'Honda',
		model: 'CB500F',
		year: 2021,
		emoji: '🏍️',
		purchased: '2023-03-11',
		purchaseCents: 549000,
		startKm: 6200,
		kmPerMonth: 950,
		litresPer100: 3.6,
		insuranceCents: 32400,
		tasks: [
			{
				name: 'Oil and filter change',
				category: 'oil',
				km: 6000,
				months: 12,
				cost: 9500,
				skipAfter: '2026-07-01'
			},
			{ name: 'Chain clean and lube', category: 'chain', km: 800 },
			{ name: 'Tyre pressure and wear check', category: 'tire', months: 2 },
			{ name: 'Tyre replacement', category: 'tire', km: 14000, cost: 32000 },
			{ name: 'Brake fluid', category: 'brake', months: 24, cost: 6500 },
			{ name: 'Air filter', category: 'custom', km: 12000, cost: 3800 }
		],
		accessories: [
			['2023-04-02', 18900, 'Tank bag and ring'],
			['2024-03-15', 8900, 'Heated grips'],
			['2025-05-20', 24500, 'Soft panniers']
		]
	},
	{
		type: 'scooter',
		name: 'Vespa',
		make: 'Piaggio',
		model: 'Vespa GTS 300',
		year: 2022,
		emoji: '🛵',
		purchased: '2023-05-06',
		purchaseCents: 495000,
		startKm: 2100,
		kmPerMonth: 420,
		litresPer100: 3.2,
		insuranceCents: 21600,
		tasks: [
			{ name: 'Oil and filter change', category: 'oil', km: 5000, months: 12, cost: 7900 },
			{ name: 'Variator belt', category: 'custom', km: 10000, months: 24, cost: 11500 },
			{
				name: 'Tyre pressure and wear check',
				category: 'tire',
				months: 1,
				skipAfter: '2026-09-01'
			},
			{ name: 'Brake pads', category: 'brake', km: 8000, cost: 6400 },
			{ name: 'Spark plug', category: 'custom', km: 10000, cost: 2200 }
		],
		accessories: [
			['2023-05-20', 14900, 'Top case'],
			['2024-11-08', 6900, 'Leg cover for winter']
		]
	},
	{
		type: 'motorcycle',
		name: 'Ténéré',
		make: 'Yamaha',
		model: 'Ténéré 700',
		year: 2023,
		emoji: '🏍️',
		purchased: '2024-02-17',
		purchaseCents: 1099000,
		startKm: 0,
		kmPerMonth: 1150,
		litresPer100: 4.3,
		insuranceCents: 41800,
		tasks: [
			{ name: 'Oil and filter change', category: 'oil', km: 10000, months: 12, cost: 12900 },
			{ name: 'Chain clean and lube', category: 'chain', km: 600 },
			{ name: 'Valve clearance check', category: 'custom', km: 40000, cost: 38000 },
			{ name: 'Tyre replacement', category: 'tire', km: 9000, cost: 29500 },
			{ name: 'Brake fluid', category: 'brake', months: 24, cost: 6500 },
			{ name: 'Coolant', category: 'custom', months: 36, cost: 5400 }
		],
		accessories: [
			['2024-03-01', 39900, 'Crash bars and skid plate'],
			['2024-04-12', 64900, 'Aluminium panniers'],
			['2025-02-22', 12900, 'Rally seat']
		]
	}
];

function fail(message) {
	console.error(`db:seed-demo: ${message}`);
	process.exit(1);
}

function mulberry32(seed) {
	return () => {
		seed |= 0;
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function addMonths(date, months) {
	const d = new Date(`${date}T00:00:00Z`);
	const day = d.getUTCDate();
	d.setUTCDate(1);
	d.setUTCMonth(d.getUTCMonth() + months);
	const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(day, last));
	return d.toISOString().slice(0, 10);
}

function addDays(date, days) {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

// Matches the "balanced" due soon window in src/lib/db/repositories/maintenance.ts
export function trackerStatus(t, odometer, today) {
	let status = 'ok';
	if (t.km) {
		const left = t.lastKm + t.km - odometer;
		if (left <= 0) return 'overdue';
		if (left <= Math.min(t.km * 0.2, 500)) status = 'due';
	}
	if (t.months) {
		const due = addMonths(t.lastDate, t.months);
		if (due <= today) return 'overdue';
		if (due <= addDays(today, 14)) status = 'due';
	}
	return status;
}

export function simulate(spec, rand) {
	let odometer = spec.startKm;
	const tasks = spec.tasks.map((t) => ({ ...t, lastDate: spec.purchased, lastKm: spec.startKm }));
	const readings = [];
	const services = [];
	const fuel = [];
	let month = addMonths(spec.purchased.slice(0, 8) + '01', 1);

	while (month <= END) {
		const date = addDays(month, 2 + Math.floor(rand() * 24));
		const day = date > END ? END : date;
		const m = Number(month.slice(5, 7)) - 1;
		const km = Math.round(spec.kmPerMonth * SEASON[m] * (0.75 + rand() * 0.5));
		odometer += km;
		readings.push({ date: day, odometer });

		if (km > 150) {
			const litres = (km / 100) * spec.litresPer100;
			fuel.push({ date: day, odometer, cents: Math.round(litres * (185 + rand() * 25)) });
		}

		const done = tasks.filter((t) => {
			if (t.skipAfter && day >= t.skipAfter) return false;
			const byKm = t.km && odometer >= t.lastKm + t.km;
			const byDate = t.months && addMonths(t.lastDate, t.months) <= day;
			return byKm || byDate;
		});
		if (done.length) {
			for (const t of done) {
				t.lastDate = day;
				t.lastKm = odometer;
			}
			services.push({ date: day, odometer, tasks: done });
		}
		month = addMonths(month, 1);
	}
	return { odometer, tasks, readings, services, fuel };
}

function copyAsset(storageRoot, name, key) {
	const dest = join(storageRoot, key);
	mkdirSync(dirname(dest), { recursive: true });
	copyFileSync(join(ASSETS, name), dest);
	return statSync(dest).size;
}

async function main() {
	if (process.env.NODE_ENV === 'production') fail('refusing to run with NODE_ENV=production.');

	const url = process.env.DATABASE_URL ?? './data/motomate.db';
	const storageRoot = process.env.STORAGE_LOCAL_PATH ?? './uploads';
	runMigrations({ logger: () => {} });

	const db = new Database(url);
	db.pragma('foreign_keys = ON');
	try {
		if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(EMAIL)) {
			console.log(`db:seed-demo: ${EMAIL} already exists, nothing to do.`);
			return;
		}
		const others = db.prepare('SELECT count(*) AS n FROM users').get().n;
		if (others > 0 && !process.argv.includes('--force')) {
			fail(`${url} has ${others} other account(s). Use an empty database, or pass --force.`);
		}

		const passwordHash = await hash(PASSWORD, ARGON2_OPTS);
		const userId = generateId(21);
		const rand = mulberry32(20230311);
		const vehicleIds = VEHICLES.map(() => generateId(21));
		const pdfKey = `files/${userId}/${vehicleIds[0]}/${generateId(21)}.pdf`;
		const gpxKey = `files/${userId}/${vehicleIds[0]}/${generateId(21)}.gpx`;
		const pdfSize = copyAsset(storageRoot, 'dealer-service-1000km.pdf', pdfKey);
		const gpxSize = copyAsset(storageRoot, 'eifel-route.gpx', gpxKey);

		const insert = {
			user: db.prepare(
				`INSERT INTO users (id, email, password_hash, onboarding_done, settings, created_at)
				 VALUES (?, ?, ?, 1, ?, ?)`
			),
			vehicle: db.prepare(
				`INSERT INTO vehicles (id, user_id, type, name, make, model, year, current_odometer,
				 current_measurement, current_measurement_unit, odometer_unit, purchase_price_cents,
				 purchase_price_currency, meta, sort_order, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'km', 'km', ?, 'EUR', ?, ?, ?)`
			),
			template: db.prepare(
				`INSERT INTO task_templates (id, user_id, vehicle_id, name, category, interval_km,
				 interval_measurement, interval_unit, interval_months, is_preset, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
			),
			tracker: db.prepare(
				`INSERT INTO active_trackers (id, vehicle_id, template_id, last_done_at, last_done_odometer,
				 last_done_measurement, next_due_at, next_due_odometer, next_due_measurement,
				 measurement_unit, status, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			),
			service: db.prepare(
				`INSERT INTO service_logs (id, vehicle_id, tracker_id, serviced_tracker_ids, performed_at,
				 odometer_at_service, measurement_at_service, measurement_unit, cost_cents, currency,
				 notes, attachments, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, 'km', ?, 'EUR', ?, ?, ?)`
			),
			reading: db.prepare(
				`INSERT INTO odometer_logs (id, vehicle_id, user_id, odometer, measurement,
				 measurement_unit, kind, recorded_at, created_at)
				 VALUES (?, ?, ?, ?, ?, 'km', 'odometer', ?, ?)`
			),
			finance: db.prepare(
				`INSERT INTO finance_transactions (id, vehicle_id, user_id, category, amount_cents,
				 currency, notes, performed_at, odometer_at_transaction, measurement_at_transaction,
				 measurement_unit, created_at)
				 VALUES (?, ?, ?, ?, ?, 'EUR', ?, ?, ?, ?, ?, ?)`
			),
			document: db.prepare(
				`INSERT INTO documents (id, vehicle_id, user_id, name, title, doc_type, storage_key,
				 mime_type, size_bytes, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			),
			travel: db.prepare(
				`INSERT INTO travels (id, vehicle_id, user_id, title, start_date, duration_days, remark,
				 total_expenses_cents, currency, gpx_document_ids, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'EUR', ?, ?)`
			),
			note: db.prepare(
				`INSERT INTO vehicle_notes (id, vehicle_id, user_id, title, content, doc_refs, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)`
			)
		};

		db.transaction(() => {
			insert.user.run(
				userId,
				EMAIL,
				passwordHash,
				JSON.stringify({ theme: 'system', currency: 'EUR', odometer_unit: 'km', locale: 'en' }),
				'2023-03-01 09:00:00'
			);

			VEHICLES.forEach((spec, index) => {
				const vehicleId = vehicleIds[index];
				const sim = simulate(spec, rand);
				insert.vehicle.run(
					vehicleId,
					userId,
					spec.type,
					spec.name,
					spec.make,
					spec.model,
					spec.year,
					sim.odometer,
					sim.odometer,
					spec.purchaseCents,
					JSON.stringify({ avatar_emoji: spec.emoji }),
					index,
					`${spec.purchased} 12:00:00`
				);

				const trackerIds = new Map();
				for (const t of sim.tasks) {
					const templateId = generateId(21);
					const trackerId = generateId(21);
					trackerIds.set(t.name, trackerId);
					insert.template.run(
						templateId,
						userId,
						vehicleId,
						t.name,
						t.category,
						t.km ?? null,
						t.km ?? null,
						t.km ? 'km' : null,
						t.months ?? null,
						`${spec.purchased} 12:00:00`
					);
					insert.tracker.run(
						trackerId,
						vehicleId,
						templateId,
						t.lastDate,
						t.lastKm,
						t.lastKm,
						t.months ? addMonths(t.lastDate, t.months) : null,
						t.km ? t.lastKm + t.km : null,
						t.km ? t.lastKm + t.km : null,
						t.km ? 'km' : null,
						trackerStatus(t, sim.odometer, END),
						`${spec.purchased} 12:00:00`
					);
				}

				for (const s of sim.services) {
					const ids = s.tasks.map((t) => trackerIds.get(t.name));
					const cost = s.tasks.reduce((sum, t) => sum + (t.cost ?? 0), 0);
					insert.service.run(
						generateId(21),
						vehicleId,
						ids[0],
						JSON.stringify(ids.slice(1)),
						s.date,
						s.odometer,
						s.odometer,
						cost || null,
						s.tasks.map((t) => t.name).join(', '),
						'[]',
						`${s.date} 18:00:00`
					);
				}

				for (const r of sim.readings) {
					insert.reading.run(
						generateId(21),
						vehicleId,
						userId,
						r.odometer,
						r.odometer,
						r.date,
						`${r.date} 19:00:00`
					);
				}
				for (const f of sim.fuel) {
					insert.finance.run(
						generateId(21),
						vehicleId,
						userId,
						'fuel',
						f.cents,
						'Fuel',
						f.date,
						f.odometer,
						f.odometer,
						'km',
						`${f.date} 19:00:00`
					);
				}
				for (let year = Number(spec.purchased.slice(0, 4)); year <= 2026; year++) {
					const date = `${year}${spec.purchased.slice(4)}`;
					if (date > END) continue;
					insert.finance.run(
						generateId(21),
						vehicleId,
						userId,
						'insurance',
						spec.insuranceCents + (year - 2023) * 900,
						`Insurance ${year}`,
						date,
						null,
						null,
						null,
						`${date} 10:00:00`
					);
					insert.finance.run(
						generateId(21),
						vehicleId,
						userId,
						'administrative',
						spec.type === 'scooter' ? 7200 : 15600,
						`Road tax ${year}`,
						addDays(date, 3),
						null,
						null,
						null,
						`${date} 10:00:00`
					);
				}
				for (const [date, cents, notes] of spec.accessories) {
					insert.finance.run(
						generateId(21),
						vehicleId,
						userId,
						'accessories',
						cents,
						notes,
						date,
						null,
						null,
						null,
						`${date} 10:00:00`
					);
				}
			});

			const [cb, vespa, tenere] = vehicleIds;
			const pdfId = generateId(21);
			const gpxId = generateId(21);
			insert.document.run(
				pdfId,
				cb,
				userId,
				'dealer-service-1000km.pdf',
				'Dealer service invoice',
				'service',
				pdfKey,
				'application/pdf',
				pdfSize,
				'2023-03-11 12:00:00'
			);
			insert.document.run(
				gpxId,
				cb,
				userId,
				'eifel-route.gpx',
				'Eifel route, Germany',
				'route',
				gpxKey,
				'application/gpx+xml',
				gpxSize,
				'2025-06-16 20:00:00'
			);

			insert.travel.run(
				generateId(21),
				cb,
				userId,
				'Germany, Eifel',
				'2025-06-14',
				2,
				'Weekend through the Eifel, about 450 km.',
				18000,
				JSON.stringify([gpxId, null]),
				'2025-06-16 20:00:00'
			);
			insert.travel.run(
				generateId(21),
				vespa,
				userId,
				'Belgium, Ardennes',
				'2024-08-17',
				1,
				'Day trip via Spa and La Roche-en-Ardenne.',
				4500,
				'[]',
				'2024-08-17 21:00:00'
			);
			insert.travel.run(
				generateId(21),
				tenere,
				userId,
				'France, Vosges',
				'2026-05-22',
				4,
				'Route des Crêtes and gravel tracks near Gérardmer.',
				61000,
				'[]',
				'2026-05-26 20:00:00'
			);

			insert.note.run(
				generateId(21),
				cb,
				userId,
				'Suspension setup',
				`Front preload at 3 of 5. Rear one click softer than stock for solo riding.\n\nSettings from delivery are on the [dealer service invoice](/api/files?key=${pdfKey}).`,
				JSON.stringify([pdfId]),
				'2023-04-10 20:00:00'
			);
			insert.note.run(
				generateId(21),
				tenere,
				userId,
				'Tyre pressures',
				'Road: 2.25 bar front, 2.5 bar rear.\n\nGravel: 1.8 bar front, 2.0 bar rear. Pump back up before the motorway.',
				'[]',
				'2024-05-02 20:00:00'
			);
		})();

		console.log(`db:seed-demo: seeded 3 vehicles for ${EMAIL} / ${PASSWORD}`);
	} finally {
		db.close();
	}
}

if (import.meta.main ?? process.argv[1]?.endsWith('seed-dev.js')) {
	main().catch((err) => fail(err.message));
}
