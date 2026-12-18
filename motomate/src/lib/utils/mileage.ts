export interface Reading {
	odometer: number;
	recorded_at: string;
}

interface Point {
	t: number;
	odo: number;
}

export function monthStart(ym: string): number {
	return Date.parse(ym + '-01T00:00:00Z');
}

function nextMonth(ym: string): string {
	const [y, m] = ym.split('-').map(Number);
	return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function shiftMonth(ym: string, n: number): string {
	const [y, m] = ym.split('-').map(Number);
	const total = y * 12 + (m - 1) + n;
	return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function monthRange(startYm: string, endYm: string): string[] {
	const months: string[] = [];
	for (let ym = startYm; ym <= endYm; ym = nextMonth(ym)) months.push(ym);
	return months;
}

export function cleanReadings(readings: Reading[]): Point[] {
	const sorted = readings
		.map((r) => ({ t: Date.parse(r.recorded_at.slice(0, 10) + 'T00:00:00Z'), odo: r.odometer }))
		.filter((p) => Number.isFinite(p.t))
		.sort((a, b) => a.t - b.t || a.odo - b.odo);
	const out: Point[] = [];
	for (const p of sorted) {
		if (out.length && p.odo < out[out.length - 1].odo) continue;
		if (out.length && out[out.length - 1].t === p.t) out[out.length - 1] = p;
		else out.push(p);
	}
	return out;
}

function odometerAt(points: Point[], t: number): number {
	if (t <= points[0].t) return points[0].odo;
	const last = points[points.length - 1];
	if (t >= last.t) return last.odo;
	let i = 1;
	while (points[i].t < t) i++;
	const a = points[i - 1];
	const b = points[i];
	return a.odo + ((b.odo - a.odo) * (t - a.t)) / (b.t - a.t);
}

export function monthlyDistance(points: Point[], months: string[]): number[] {
	if (points.length === 0) return months.map(() => 0);
	return months.map(
		(ym) => odometerAt(points, monthStart(nextMonth(ym))) - odometerAt(points, monthStart(ym))
	);
}

export function monthlyOdometer(points: Point[], months: string[]): (number | null)[] {
	return months.map((ym) => {
		const end = monthStart(nextMonth(ym));
		if (points.length === 0 || end <= points[0].t) return null;
		return odometerAt(points, end);
	});
}
