<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		variant = 'info',
		children,
		actions
	}: {
		variant?: 'info' | 'warn' | 'error';
		children: Snippet;
		actions?: Snippet;
	} = $props();
</script>

<div class="banner banner--{variant}">
	<div class="banner-info">{@render children()}</div>
	{#if actions}
		<div class="banner-actions">{@render actions()}</div>
	{/if}
</div>

<style>
	.banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
		background: var(--bg-muted);
		border-radius: 8px;
		font-size: var(--text-sm);
		flex-wrap: wrap;
	}
	.banner--warn :global(.banner-title) {
		color: var(--status-due);
	}
	.banner--error :global(.banner-title) {
		color: var(--status-overdue);
	}

	.banner-info {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: var(--space-2);
		min-width: 0;
	}

	.banner-actions {
		display: flex;
		gap: var(--space-1);
		flex-shrink: 0;
	}

	:global(.banner-title) {
		color: var(--text);
		font-weight: 500;
	}
	:global(.banner-desc) {
		color: var(--text-muted);
	}
	:global(.banner-hint--warn) {
		color: var(--status-due);
	}

	:global(.banner-btn) {
		min-height: 36px;
		padding: 0 var(--space-2);
		font-family: inherit;
		font-size: var(--text-sm);
		font-weight: 500;
		white-space: nowrap;
		background: none;
		border: none;
		border-radius: 6px;
		cursor: pointer;
		transition:
			background 0.1s,
			color 0.1s;
	}
	:global(.banner-btn:hover:not(:disabled)) {
		background: color-mix(in srgb, var(--text) 6%, transparent);
	}
	:global(.banner-btn:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	:global(.banner-btn--secondary) {
		color: var(--text-muted);
	}
	:global(.banner-btn--primary) {
		color: var(--accent);
	}
	:global(.banner-btn:disabled) {
		opacity: 0.6;
		cursor: default;
	}
</style>
