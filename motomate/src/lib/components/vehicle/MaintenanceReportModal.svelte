<script lang="ts">
	import { untrack } from 'svelte';
	import Modal from '#lib/components/ui/Modal.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Toggle from '#lib/components/ui/Toggle.svelte';
	import ViewToggle from '#lib/components/ui/ViewToggle.svelte';
	import { _ } from '#lib/i18n/index.js';

	export interface ReportOptions {
		trackers: { id: string; name: string }[];
		excludedTrackerIds: string[];
		includeAttachments: boolean;
		includeNotes: boolean;
		hasNotes: boolean;
	}

	let {
		open = $bindable(false),
		vehicleId,
		options,
		from = '',
		to = ''
	}: {
		open?: boolean;
		vehicleId: string;
		options: ReportOptions;
		from?: string;
		to?: string;
	} = $props();

	let format = $state<'pdf' | 'csv'>('pdf');
	let dateFrom = $state(untrack(() => from));
	let dateTo = $state(untrack(() => to));
	let excludedTrackerIds = $state(untrack(() => new Set(options.excludedTrackerIds)));
	let includeFinance = $state(true);
	let includeAttachments = $state(untrack(() => options.includeAttachments));
	let includeNotes = $state(untrack(() => options.includeNotes));
	let downloading = $state(false);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			dateFrom = from;
			dateTo = to;
			excludedTrackerIds = new Set(options.excludedTrackerIds);
			includeAttachments = options.includeAttachments;
			includeNotes = options.includeNotes;
		});
	});

	async function download() {
		downloading = true;
		await fetch('/api/prefs', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				page_prefs: {
					maintenance_report_pdf: { [vehicleId]: [...excludedTrackerIds] },
					maintenance_report_opts: { [vehicleId]: { includeAttachments, includeNotes } }
				}
			})
		});
		const params = new URLSearchParams();
		if (!includeFinance) params.set('noFinance', '1');
		if (!includeAttachments) params.set('noAttachments', '1');
		if (includeNotes) params.set('includeNotes', '1');
		if (format === 'csv') params.set('format', 'csv');
		if (dateFrom) params.set('from', dateFrom);
		if (dateTo) params.set('to', dateTo);
		const qs = params.toString();
		window.location.href = `/api/vehicles/${vehicleId}/report${qs ? '?' + qs : ''}`;
		downloading = false;
		open = false;
	}
</script>

<Modal {open} title={$_('vehicle.edit.settings.report.modal.title')} onclose={() => (open = false)}>
	<p class="report-desc">{$_('vehicle.edit.settings.report.modal.desc')}</p>
	<div class="report-format">
		<ViewToggle
			options={[
				{ value: 'pdf', label: 'PDF' },
				{ value: 'csv', label: 'CSV' }
			]}
			value={format}
			onchange={(v) => (format = v as typeof format)}
		/>
	</div>
	<div class="report-period">
		<label class="report-field">
			<span class="report-field-label">{$_('vehicle.edit.settings.report.modal.from')}</span>
			<input
				type="date"
				class="report-input mono"
				bind:value={dateFrom}
				max={dateTo || undefined}
			/>
		</label>
		<label class="report-field">
			<span class="report-field-label">{$_('vehicle.edit.settings.report.modal.to')}</span>
			<input
				type="date"
				class="report-input mono"
				bind:value={dateTo}
				min={dateFrom || undefined}
			/>
		</label>
	</div>
	<ul class="report-options">
		{#each options.trackers as tracker (tracker.id)}
			<li>
				<label class="report-option">
					<span>{tracker.name}</span>
					<Toggle
						small
						label={tracker.name}
						bind:checked={
							() => !excludedTrackerIds.has(tracker.id),
							(on) => {
								const next = new Set(excludedTrackerIds);
								if (on) next.delete(tracker.id);
								else next.add(tracker.id);
								excludedTrackerIds = next;
							}
						}
					/>
				</label>
			</li>
		{/each}
	</ul>
	<div class="report-divider"></div>
	<ul class="report-options">
		<li>
			<label class="report-option">
				<span>{$_('vehicle.edit.settings.report.modal.includeFinance')}</span>
				<Toggle
					small
					label={$_('vehicle.edit.settings.report.modal.includeFinance')}
					bind:checked={includeFinance}
				/>
			</label>
		</li>
		{#if options.hasNotes}
			<li>
				<label class="report-option">
					<span>{$_('vehicle.edit.settings.report.modal.includeNotes')}</span>
					<Toggle
						small
						label={$_('vehicle.edit.settings.report.modal.includeNotes')}
						bind:checked={includeNotes}
					/>
				</label>
			</li>
		{/if}
		{#if format === 'pdf'}
			<li>
				<label class="report-option">
					<span>{$_('vehicle.edit.settings.report.modal.includeAttachments')}</span>
					<Toggle
						small
						label={$_('vehicle.edit.settings.report.modal.includeAttachments')}
						bind:checked={includeAttachments}
					/>
				</label>
			</li>
		{/if}
	</ul>
	{#snippet footer()}
		<Button variant="ghost" onclick={() => (open = false)}>
			{$_('vehicle.edit.settings.report.modal.cancel')}
		</Button>
		<Button variant="primary" loading={downloading} disabled={downloading} onclick={download}>
			{downloading
				? $_('vehicle.edit.settings.report.modal.downloading')
				: format === 'csv'
					? $_('vehicle.edit.settings.report.modal.downloadCsv')
					: $_('vehicle.edit.settings.report.modal.download')}
		</Button>
	{/snippet}
</Modal>

<style>
	.report-desc {
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin: 0 0 var(--space-4);
	}

	.report-format {
		display: flex;
		margin-bottom: var(--space-4);
	}

	.report-period {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		margin-bottom: var(--space-4);
	}

	.report-field {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.report-field-label {
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--text-muted);
	}

	.report-input {
		padding: 0.75rem;
		border: 1px solid var(--border-input);
		border-radius: var(--control-radius);
		background: var(--bg);
		color: var(--text);
		font-size: max(1rem, 16px);
		min-height: var(--field-h);
		font-variant-numeric: tabular-nums;
	}

	.report-input:hover {
		border-color: var(--border-strong);
	}

	.report-input:focus {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
		border-color: var(--accent);
	}

	.mono {
		font-family: var(--font-mono);
	}

	.report-options {
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.report-options li + li {
		border-top: 1px solid var(--border);
	}

	.report-option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 44px;
		font-size: var(--text-sm);
		color: var(--text);
		cursor: pointer;
	}

	.report-divider {
		border-top: 1px solid var(--border);
		margin: var(--space-3) 0;
	}
</style>
