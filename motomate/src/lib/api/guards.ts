import { apiError } from './response.js';
import { getVehicleById } from '#lib/db/repositories/vehicles.js';
import type { Vehicle } from '#lib/db/schema.js';
import type { User } from 'lucia';

export function requireAuth(locals: App.Locals): Response | null {
	if (!locals.user) return apiError('Unauthorized', 'UNAUTHORIZED', 401);
	return null;
}

export function requireWrite(locals: App.Locals): Response | null {
	if (locals.isApiKeyAuth && locals.apiKeyScope === 'read') {
		return apiError('Forbidden: read-only key', 'FORBIDDEN', 403);
	}
	return null;
}

export async function guardVehicle(id: string, userId: string): Promise<Vehicle | Response> {
	const vehicle = await getVehicleById(id, userId);
	if (!vehicle) return apiError('Vehicle not found', 'NOT_FOUND', 404);
	return vehicle;
}

export async function parseBody<T>(request: Request): Promise<T | Response> {
	try {
		return (await request.json()) as T;
	} catch {
		return apiError('Invalid JSON body', 'BAD_REQUEST', 400);
	}
}

export function parsePage(url: URL): { limit: number; offset: number } {
	const limit = parseInt(url.searchParams.get('limit') ?? '50');
	const offset = parseInt(url.searchParams.get('offset') ?? '0');
	return {
		limit: Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 200) : 50,
		offset: Number.isFinite(offset) ? Math.max(offset, 0) : 0
	};
}

export type ListFilter = { from?: string; to?: string; q?: string };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilter(url: URL): ListFilter | Response {
	const from = url.searchParams.get('from') || undefined;
	const to = url.searchParams.get('to') || undefined;
	if ((from && !ISO_DATE.test(from)) || (to && !ISO_DATE.test(to))) {
		return apiError('from and to must be YYYY-MM-DD', 'VALIDATION_ERROR', 400);
	}
	const q = url.searchParams.get('q')?.trim().toLowerCase().slice(0, 200) || undefined;
	return { from, to, q };
}

export function applyFilter<T>(
	items: T[],
	filter: ListFilter,
	date: (item: T) => string | null | undefined,
	text: (item: T) => (string | null | undefined)[]
): T[] {
	const { from, to, q } = filter;
	if (!from && !to && !q) return items;
	return items.filter((item) => {
		const d = date(item)?.slice(0, 10) ?? '';
		if (from && d < from) return false;
		if (to && d > to) return false;
		return !q || text(item).some((t) => t?.toLowerCase().includes(q));
	});
}

export function userCurrency(user: User): string {
	return user.settings?.currency ?? 'EUR';
}
