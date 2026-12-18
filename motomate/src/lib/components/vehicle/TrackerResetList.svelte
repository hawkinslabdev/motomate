<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { _ } from '#lib/i18n/index.js';
	import Toggle from '#lib/components/ui/Toggle.svelte';

	interface TrackerOption {
		id: string;
		status: string;
		reminder_only?: boolean | null;
		template: { name: string };
	}

	let {
		trackers,
		name,
		preselect = [],
		label
	}: { trackers: TrackerOption[]; name: string; preselect?: string[]; label?: string } = $props();

	const rank = (status: string) => (status === 'overdue' ? 0 : status === 'due' ? 1 : 2);
	const sorted = $derived(
		[...trackers].sort(
			(a, b) => rank(a.status) - rank(b.status) || a.template.name.localeCompare(b.template.name)
		)
	);

	const uid = $props.id();
	const selected = new SvelteSet<string>(untrack(() => preselect));

	function set(id: string, on: boolean) {
		if (on) selected.add(id);
		else selected.delete(id);
	}
</script>

<div class="reset-list" role="group" aria-labelledby="{uid}-label">
	<span id="{uid}-label" class="field-label">
		{label ?? $_('vehicle.forms.fields.resetCycle', { values: { optional: '' } }).trim()}
	</span>
	<ul>
		{#each sorted as t (t.id)}
			<li>
				<label class="reset-row">
					<span class="reset-name">
						{t.template.name}
						{#if t.reminder_only}
							<span class="reset-status">{$_('maintenance.tracker.reminderBadge')}</span>
						{:else if t.status === 'due' || t.status === 'overdue'}
							<span class="reset-status reset-status--{t.status}">
								{$_('maintenance.tracker.status.' + t.status)}
							</span>
						{/if}
					</span>
					<Toggle
						small
						label={t.template.name}
						bind:checked={() => selected.has(t.id), (on) => set(t.id, on)}
					/>
				</label>
				{#if selected.has(t.id)}
					<input type="hidden" {name} value={t.id} />
				{/if}
			</li>
		{/each}
	</ul>
</div>

<style>
	.reset-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.field-label {
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--text-muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--border);
	}
	.reset-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 44px;
		cursor: pointer;
	}
	.reset-name {
		font-size: var(--text-sm);
		color: var(--text);
	}
	.reset-status {
		margin-left: var(--space-2);
		font-size: var(--text-xs);
		font-weight: 500;
		color: var(--text-muted);
	}
	.reset-status--due {
		color: var(--status-due);
	}
	.reset-status--overdue {
		color: var(--status-overdue);
	}
</style>
