import type { User, Session } from 'lucia';

declare global {
	namespace App {
		interface Locals {
			user: User | null;
			session: Session | null;
			isApiKeyAuth?: boolean;
			apiKeyId?: string;
			apiKeyScope?: import('#lib/db/schema.js').ApiKeyScope;
			apiKeyMcp?: boolean;
		}
		interface Error {
			message: string;
			code?: string;
			errorId?: string;
		}
	}
}

declare global {
	const __APP_VERSION__: string;
}

export {};
