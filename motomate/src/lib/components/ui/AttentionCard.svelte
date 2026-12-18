<script lang="ts">
	import { _ } from '#lib/i18n/index.js';

	let {
		status,
		vehicleName,
		taskName,
		detail,
		onlog
	}: {
		status: 'due' | 'overdue';
		vehicleName: string;
		taskName: string;
		detail: string;
		onlog: () => void;
	} = $props();
</script>

<button type="button" class="attention-card attention-card--{status}" onclick={onlog}>
	<span class="card-body">
		<span class="card-task">{taskName}</span>
		<span class="card-meta">
			{vehicleName} · <span class="card-detail">{detail}</span>
		</span>
	</span>
	<span class="card-log">{$_('vehicle.detail.logLink')}</span>
</button>

<style>
	.attention-card {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		width: 100%;
		padding: var(--space-3) var(--space-4);
		font: inherit;
		text-align: left;
		--tone: var(--status-due);
		background: var(--bg-subtle);
		border: 1px solid var(--border);
		border-radius: 10px;
		cursor: pointer;
		transition: border-color 0.15s;
	}
	.attention-card--overdue {
		--tone: var(--status-overdue);
	}
	.attention-card:hover {
		border-color: var(--border-strong);
	}
	.card-detail {
		color: var(--tone);
	}
	.card-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}
	.attention-card:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.card-task {
		font-size: var(--text-base);
		font-weight: 500;
		line-height: var(--leading-snug);
		color: var(--text);
	}
	.attention-card:hover .card-task {
		color: var(--accent);
	}
	.card-meta {
		font-size: var(--text-sm);
		color: var(--text-muted);
	}
	.card-log {
		flex-shrink: 0;
		min-height: var(--control-h, 36px);
		padding: 0 0.875rem;
		font-family: inherit;
		font-size: var(--text-sm);
		font-weight: 500;
		white-space: nowrap;
		color: var(--text);
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: var(--control-radius, 8px);
		display: inline-flex;
		align-items: center;
		transition:
			border-color 0.15s,
			color 0.15s;
	}
	.attention-card:hover .card-log {
		border-color: var(--accent);
		color: var(--accent);
	}
</style>
