<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance, deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { sheet } from '#lib/stores/sheet.svelte.js';
	import { drafts } from '#lib/stores/drafts.svelte.js';
	import { _, waitLocale } from '#lib/i18n/index.js';
	import { getMeasurementUnitTranslationKey } from '#lib/utils/measurement.js';
	import type { ActiveTracker, TaskTemplate } from '#lib/db/schema.js';
	import DraftBanner from '#lib/components/ui/DraftBanner.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import TrackerResetList from './TrackerResetList.svelte';
	import ServiceAttachments from './ServiceAttachments.svelte';

	type Tracker = ActiveTracker & { template: TaskTemplate };
	interface DocRecord {
		id: string;
		name: string;
		doc_type: string;
	}

	let {
		odometerUnit,
		currentOdometer,
		today,
		trackers,
		allDocs = [],
		vehicleId,
		preselect = [],
		action = '?/logService'
	}: {
		odometerUnit: 'km' | 'mi' | 'h';
		currentOdometer: number;
		today: string;
		trackers: Tracker[];
		allDocs?: DocRecord[];
		vehicleId?: string;
		preselect?: string[];
		action?: string;
	} = $props();

	$effect(() => {
		waitLocale();
	});

	const isHoursVehicle = $derived(odometerUnit === 'h');
	const unitLabel = $derived($_(getMeasurementUnitTranslationKey(odometerUnit)));
	const measurementFieldLabel = $derived(
		isHoursVehicle
			? $_('vehicle.forms.fields.usage', { values: { unit: unitLabel } })
			: $_('vehicle.forms.fields.odometer', { values: { unit: unitLabel } })
	);

	const _initDraft = untrack(() => (vehicleId ? drafts.get(vehicleId, 'service') : null));

	let performedAt = $state(untrack(() => (_initDraft?.fields.performed_at as string) ?? today));
	let odoAtService = $state(
		untrack(() => (_initDraft?.fields.odometer_at_service as string) ?? String(currentOdometer))
	);
	let notesValue = $state(
		untrack(
			() =>
				(_initDraft?.fields.notes as string) ??
				trackers.find((t) => t.id === preselect[0])?.template.name ??
				''
		)
	);
	let remarkValue = $state(untrack(() => (_initDraft?.fields.remark as string) ?? ''));
	let costValue = $state(untrack(() => (_initDraft?.fields.cost as string) ?? ''));
	let showDraftBanner = $state(!!_initDraft);

	let submitting = $state(false);
	let attachFile = $state<File | null>(null);

	function saveDraft() {
		if (!vehicleId) return;
		drafts.save(
			vehicleId,
			'service',
			{
				performed_at: performedAt,
				odometer_at_service: odoAtService,
				notes: notesValue,
				remark: remarkValue,
				cost: costValue
			},
			attachFile !== null
		);
		sheet.hint = $_('draft.autosaved');
	}
	const skipTarget = $derived(
		vehicleId && preselect.length === 1 ? trackers.find((t) => t.id === preselect[0]) : undefined
	);
	let confirmSkip = $state(false);
	let skipping = $state(false);

	async function skip() {
		if (!skipTarget) return;
		skipping = true;
		const body = new FormData();
		body.set('tracker_id', skipTarget.id);
		const res = await fetch(`/vehicles/${vehicleId}/maintenance?/skipTracker`, {
			method: 'POST',
			headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
			body
		});
		const result = deserialize(await res.text());
		skipping = false;
		confirmSkip = false;
		if (result.type === 'success') {
			await invalidateAll();
			sheet.closeSheet();
		}
	}

	function discardDraft() {
		if (vehicleId) drafts.clear(vehicleId, 'service');
		showDraftBanner = false;
		performedAt = today;
		odoAtService = String(currentOdometer);
		notesValue = '';
		remarkValue = '';
		costValue = '';
		attachFile = null;
	}
</script>

<form
	method="POST"
	{action}
	enctype="multipart/form-data"
	class="form"
	{@attach enhance(({ formData }) => {
		if (attachFile) formData.set('attachment_file', attachFile);
		submitting = true;
		return async ({ result, update }) => {
			await update({ navigate: false });
			submitting = false;
			if (result.type === 'success') {
				if (vehicleId) drafts.clear(vehicleId, 'service');
				sheet.closeSheet();
			}
		};
	})}
>
	{#if showDraftBanner}
		<DraftBanner
			savedAt={_initDraft!.savedAt}
			hasUnsavedFile={_initDraft!.hasUnsavedFile ?? false}
			onDiscard={discardDraft}
		/>
	{/if}
	<div class="form-row">
		<label class="field">
			<span class="field-label">{$_('vehicle.forms.fields.date')}</span>
			<input
				type="date"
				name="performed_at"
				bind:value={performedAt}
				oninput={saveDraft}
				class="input"
				required
			/>
		</label>
		<label class="field">
			<span class="field-label">{measurementFieldLabel}</span>
			<input
				type="number"
				name="odometer_at_service"
				bind:value={odoAtService}
				oninput={saveDraft}
				min="0"
				class="input mono"
				required
			/>
		</label>
	</div>

	{#if trackers.length > 0}
		<TrackerResetList {trackers} name="reset_trackers" {preselect} />
	{/if}

	<label class="field">
		<span class="field-label">{$_('vehicle.forms.fields.description')}</span>
		<input
			type="text"
			name="notes"
			bind:value={notesValue}
			oninput={saveDraft}
			placeholder={$_('vehicle.forms.placeholders.description')}
			maxlength="200"
			class="input"
		/>
	</label>

	<label class="field">
		<span class="field-label">
			{$_('vehicle.forms.fields.remark', { values: { optional: $_('common.optional') } })}
		</span>
		<input
			type="text"
			name="remark"
			bind:value={remarkValue}
			oninput={saveDraft}
			placeholder={$_('vehicle.forms.placeholders.additionalDetails')}
			maxlength="200"
			class="input"
		/>
	</label>

	<label class="field">
		<span class="field-label">
			{$_('vehicle.forms.fields.cost', { values: { optional: $_('common.optional') } })}
		</span>
		<input
			type="number"
			name="cost"
			bind:value={costValue}
			oninput={saveDraft}
			min="0"
			step="0.01"
			placeholder={$_('vehicle.forms.placeholders.cost')}
			class="input mono"
		/>
	</label>

	<ServiceAttachments {allDocs} bind:file={attachFile} onchange={saveDraft} />

	<div class="form-actions">
		<button type="submit" class="btn-primary" disabled={submitting}>
			{submitting ? $_('common.saving') : $_('vehicle.forms.submit.service')}
		</button>
		{#if skipTarget}
			<button type="button" class="btn-ghost" onclick={() => (confirmSkip = true)}>
				{$_('maintenance.skip.button')}
			</button>
		{/if}
		<button type="button" class="btn-ghost" onclick={() => sheet.closeSheet()}>
			{$_('common.cancel')}
		</button>
	</div>
</form>

{#if confirmSkip && skipTarget}
	<ConfirmDialog
		open={true}
		title={$_('maintenance.skip.title', { values: { name: skipTarget.template.name } })}
		description={$_('maintenance.skip.description')}
		confirmLabel={$_('maintenance.skip.confirm')}
		cancelLabel={$_('maintenance.skip.cancel')}
		danger={false}
		loading={skipping}
		onconfirm={skip}
		onclose={() => (confirmSkip = false)}
	/>
{/if}

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	/* The sheet is 420px on desktop, so paired fields stack rather than share a row */
	.form-row {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	.field-label {
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--text-muted);
	}

	.input {
		padding: 0.75rem;
		border: 1px solid var(--border-input);
		border-radius: var(--control-radius);
		background: var(--bg);
		color: var(--text);
		font-size: var(--text-md);
		width: 100%;
		min-height: var(--field-h);
		box-sizing: border-box;
	}

	.input:hover {
		border-color: var(--border-strong);
	}

	.input:focus {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
		border-color: var(--accent);
	}

	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}

	.form-actions {
		display: flex;
		gap: var(--space-3);
		padding-top: var(--space-2);
	}

	.form-actions > * {
		flex: 1;
	}

	.form-actions > .btn-primary {
		flex: 2;
	}

	.btn-primary {
		padding: 0.75rem 1.25rem;
		background: var(--accent);
		color: var(--accent-fg);
		border: none;
		border-radius: var(--control-radius);
		font-size: var(--text-sm);
		font-weight: 500;
		cursor: pointer;
		min-height: var(--field-h);
	}

	.btn-primary:hover {
		background: var(--accent-hover);
	}

	.btn-primary:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.btn-ghost {
		padding: 0.75rem 1.25rem;
		background: transparent;
		border: 1px solid var(--border);
		border-radius: var(--control-radius);
		font-size: var(--text-sm);
		font-weight: 500;
		cursor: pointer;
		color: var(--text-muted);
		min-height: var(--field-h);
	}

	.btn-ghost:hover {
		background: var(--bg-muted);
		color: var(--text);
	}
</style>
