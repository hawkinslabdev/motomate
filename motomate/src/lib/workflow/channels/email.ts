import {
	SMTP_HOST,
	SMTP_PORT,
	SMTP_SECURE,
	SMTP_USER,
	SMTP_PASS,
	SMTP_REJECT_UNAUTHORIZED,
	SMTP_FROM
} from '$app/env/private';
import { escapeHtml } from '#lib/utils/markdown.js';
import { createSignedToken, verifySignedToken } from '#lib/server/signed-token.js';
import { serverT } from '#lib/i18n/server.js';
import { renderTemplate } from '#lib/workflow/rules.js';
import type { NotificationChannels } from '#lib/db/schema.js';

export async function dispatchEmail(
	toAddress: string,
	subject: string,
	body: string
): Promise<void> {
	if (!SMTP_HOST) {
		throw new Error('SMTP_HOST is not configured');
	}

	const nodemailer = await import('nodemailer');
	const port = parseInt(SMTP_PORT ?? '587');
	// SMTP_SECURE: 'true' = implicit TLS (port 465), 'false' = plaintext/STARTTLS, default auto-detects from port
	const secure = SMTP_SECURE !== undefined ? SMTP_SECURE === 'true' : port === 465;
	const transporter = nodemailer.default.createTransport({
		host: SMTP_HOST,
		port,
		secure,
		auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
		tls: {
			// SMTP_REJECT_UNAUTHORIZED: set to 'false' to allow self-signed certs (e.g. local mail servers)
			rejectUnauthorized: SMTP_REJECT_UNAUTHORIZED !== 'false'
		},
		connectionTimeout: 10_000,
		socketTimeout: 10_000
	});

	await transporter.sendMail({
		from: SMTP_FROM ?? 'noreply@motomate.local',
		to: toAddress,
		subject,
		text: body,
		html: `<p>${escapeHtml(body).replace(/\n/g, '<br/>')}</p>`
	});
}

const CONFIRM_PURPOSE = 'notify-email';
const CONFIRM_TTL_MS = 24 * 60 * 60 * 1000;

type ConfirmPayload = { uid: string; addr: string };

export function isEmailConfirmed(email: NotificationChannels['email']): boolean {
	return !!email?.address && email.address.toLowerCase() === email.verified_address?.toLowerCase();
}

export function verifyEmailConfirmToken(token: string): ConfirmPayload | null {
	return verifySignedToken<ConfirmPayload>(CONFIRM_PURPOSE, token);
}

export async function sendEmailConfirmation(
	userId: string,
	address: string,
	locale: string,
	origin: string
): Promise<void> {
	const token = createSignedToken<ConfirmPayload>(
		CONFIRM_PURPOSE,
		{ uid: userId, addr: address },
		CONFIRM_TTL_MS
	);
	const link = `${origin}/settings/notifications/confirm?token=${token}`;
	const subject = await serverT('settings.notifications.channels.email.confirmSubject', locale);
	const body = await serverT('settings.notifications.channels.email.confirmBody', locale);
	await dispatchEmail(address, subject, renderTemplate(body, { link }));
}
