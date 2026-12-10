<script lang="ts">
	import { toasts } from '#lib/stores/toasts.svelte.js';
	import { _ } from '#lib/i18n/index.js';
</script>

<div class="toast-stack" aria-live="polite" aria-atomic="false">
	{#each toasts.items as toast (toast.id)}
		<div class="toast toast--{toast.type}" role="status">
			<svg
				class="toast-icon"
				width="16"
				height="16"
				viewBox="0 0 16 16"
				fill="none"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				{#if toast.type === 'success'}
					<path d="M3.5 8.5l3 3 6-7" />
				{:else if toast.type === 'error'}
					<circle cx="8" cy="8" r="6.25" />
					<path d="M8 4.75v3.75M8 11.25v0" />
				{:else}
					<circle cx="8" cy="8" r="6.25" />
					<path d="M8 7.25v4M8 4.75v0" />
				{/if}
			</svg>
			<span class="toast-message">{toast.message}</span>
			<button
				onclick={() => toasts.remove(toast.id)}
				aria-label={$_('layout.notifications.dismiss')}
				class="toast-close"
			>
				<svg
					width="14"
					height="14"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</div>
	{/each}
</div>

<style>
	.toast-stack {
		position: fixed;
		top: 1rem;
		right: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		z-index: 500;
		max-width: 360px;
		pointer-events: none;
	}

	@media (max-width: 768px) {
		.toast-stack {
			top: auto;
			bottom: calc(5rem + env(safe-area-inset-bottom));
			right: 1rem;
			left: 1rem;
			max-width: none;
		}
	}
	.toast {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--bg);
		box-shadow: 0 6px 24px -8px rgba(0, 0, 0, 0.18);
		font-size: var(--text-sm);
		line-height: var(--leading-snug);
		color: var(--text);
		animation: toast-in 0.25s cubic-bezier(0.16, 1, 0.3, 1);
		pointer-events: auto;
	}
	.toast--error {
		background: color-mix(in srgb, var(--status-overdue) 6%, var(--bg));
		border-color: color-mix(in srgb, var(--status-overdue) 30%, var(--border));
	}
	.toast-icon {
		flex-shrink: 0;
		margin-top: 0.125rem;
		color: var(--text-subtle);
	}
	.toast--error .toast-icon {
		color: var(--status-overdue);
	}
	.toast--info .toast-icon {
		color: var(--accent);
	}
	.toast-message {
		flex: 1;
	}
	.toast-close {
		flex-shrink: 0;
		background: none;
		border: none;
		cursor: pointer;
		color: var(--text-subtle);
		padding: 0.25rem;
		margin: -0.125rem -0.25rem 0 0;
		display: flex;
		border-radius: 4px;
	}
	.toast-close:hover {
		background: var(--bg-muted);
		color: var(--text);
	}
	@keyframes toast-in {
		from {
			transform: translateX(0.75rem);
			opacity: 0;
		}
		to {
			transform: none;
			opacity: 1;
		}
	}

	@media (max-width: 768px) {
		.toast {
			animation-name: toast-in-mobile;
		}
		@keyframes toast-in-mobile {
			from {
				transform: translateY(0.5rem);
				opacity: 0;
			}
			to {
				transform: none;
				opacity: 1;
			}
		}
	}
</style>
