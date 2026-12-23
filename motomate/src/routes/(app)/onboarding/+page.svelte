<script lang="ts">
	import type { PageData } from './$types';
	import { _ } from '#lib/i18n/index.js';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { formatNumber } from '#lib/utils/format.js';
	import Toggle from '#lib/components/ui/Toggle.svelte';
	import {
		DEFAULT_ODOMETER_UNIT,
		MEASUREMENT_UNITS,
		getMeasurementUnitTranslationKey,
		type MeasurementUnit
	} from '#lib/utils/measurement.js';

	let {
		data,
		form
	}: {
		data: PageData;
		form: { error?: boolean | string } | null;
	} = $props();

	let step = $state<1 | 2>(1);
	let submitting = $state(false);

	let vehicleType = $state<'motorcycle' | 'scooter' | 'bike' | 'other'>('motorcycle');
	let make = $state('');
	let model = $state('');
	let year = $state(new Date().getFullYear());
	let odometer = $state<number | null>(null);
	let odometerUnit = $state<MeasurementUnit>(
		untrack(() => data.defaultOdometerUnit ?? DEFAULT_ODOMETER_UNIT)
	);
	let selectedCategories = $state(['oil', 'tire', 'chain_lube', 'chain_tension', 'brake']);
	let lastServiceDate = $state('');
	let lastServiceOdo = $state('');

	const PRESETS_BY_TYPE: Record<string, string[]> = {
		motorcycle: ['oil', 'tire', 'chain_lube', 'chain_tension', 'brake'],
		scooter: ['oil', 'tire', 'belt', 'brake', 'air_filter'],
		bike: ['tire', 'chain_lube', 'brake', 'cable_check'],
		other: ['oil', 'tire', 'brake', 'air_filter', 'battery']
	};
	const HOUR_PRESETS_BY_TYPE: Record<string, string[]> = {
		motorcycle: ['oil', 'tire', 'chain_lube', 'chain_tension', 'brake'],
		scooter: [],
		bike: [],
		other: ['oil', 'tire', 'chain_lube', 'chain_tension', 'brake']
	};

	const presetKeys = $derived(
		odometerUnit === 'h'
			? (HOUR_PRESETS_BY_TYPE[vehicleType] ?? HOUR_PRESETS_BY_TYPE.motorcycle)
			: (PRESETS_BY_TYPE[vehicleType] ?? PRESETS_BY_TYPE.motorcycle)
	);
	const presets = $derived(presetKeys.map((id) => ({ id })));
	const isHoursVehicle = $derived(odometerUnit === 'h');
	const currentReadingTitle = $derived(
		isHoursVehicle ? $_('onboarding.odometer.hoursTitle') : $_('onboarding.odometer.title')
	);
	const lastServiceReadingLabel = $derived(
		isHoursVehicle
			? $_('onboarding.lastService.hoursReading')
			: $_('onboarding.lastService.odometer')
	);

	// Reset selection when vehicle type changes
	$effect(() => {
		selectedCategories = [...presetKeys];
	});

	const VEHICLE_TYPE_OPTIONS = ['motorcycle', 'scooter', 'bike', 'other'] as const;

	function toggleCategory(id: string) {
		if (selectedCategories.includes(id)) {
			selectedCategories = selectedCategories.filter((c) => c !== id);
		} else {
			selectedCategories = [...selectedCategories, id];
		}
	}

	function next(e: MouseEvent) {
		const fields = (e.currentTarget as HTMLElement)
			.closest('.onboarding-card')
			?.querySelectorAll<HTMLInputElement>('input, select');
		const invalid = [...(fields ?? [])].find((field) => !field.checkValidity());
		if (invalid) invalid.reportValidity();
		else step = 2;
	}

	function intervalText(key: string): string {
		const table = isHoursVehicle ? data.presetIntervals.hours : data.presetIntervals.distance;
		const [every, months] = table[vehicleType]?.[key] ?? [null, null];
		const parts: string[] = [];
		if (every) {
			parts.push(
				`${formatNumber(every, data.formatLocale)} ${$_(getMeasurementUnitTranslationKey(odometerUnit))}`
			);
		}
		if (months) parts.push($_('onboarding.presets.months', { values: { count: months } }));
		return parts.length
			? $_('onboarding.presets.every', { values: { interval: parts.join(' / ') } })
			: '';
	}
</script>

<svelte:head><title>{$_('onboarding.welcome.title')} &middot; MotoMate</title></svelte:head>

<div class="onboarding">
	<div class="onboarding-card">
		{#if step === 1}
			<h1 class="step-title">{$_('onboarding.details.title')}</h1>
			<div class="form-fields">
				<div class="field">
					<span class="field-label" id="type-label">{$_('onboarding.type.title')}</span>
					<div class="type-row" role="radiogroup" aria-labelledby="type-label">
						{#each VEHICLE_TYPE_OPTIONS as val}
							<button
								type="button"
								role="radio"
								aria-checked={vehicleType === val}
								class="type-chip"
								onclick={() => (vehicleType = val)}
							>
								{$_('vehicle.add.types.' + val)}
							</button>
						{/each}
					</div>
				</div>
				<div class="field-row">
					<label class="field">
						<span class="field-label">{$_('onboarding.details.make')}</span>
						<input
							bind:value={make}
							type="text"
							placeholder={$_('onboarding.details.placeholders.make')}
							class="input"
							required
						/>
					</label>
					<label class="field">
						<span class="field-label">{$_('onboarding.details.model')}</span>
						<input
							bind:value={model}
							type="text"
							placeholder={$_('onboarding.details.placeholders.model')}
							class="input"
							required
						/>
					</label>
				</div>
				<div class="field-row">
					<label class="field">
						<span class="field-label">{$_('onboarding.details.year')}</span>
						<input
							bind:value={year}
							type="number"
							required
							min="1900"
							max={new Date().getFullYear() + 1}
							class="input mono"
						/>
					</label>
					<div class="field">
						<label class="field-label" for="odometer">{currentReadingTitle}</label>
						<div class="odo-input-row">
							<input
								id="odometer"
								bind:value={odometer}
								type="number"
								min="0"
								required
								inputmode="numeric"
								class="input mono"
								placeholder={$_('onboarding.odometer.placeholder')}
							/>
							<select
								bind:value={odometerUnit}
								class="input unit-select"
								aria-label={$_('vehicle.edit.measurementUnit.title')}
							>
								{#each MEASUREMENT_UNITS as unit}
									<option value={unit}>{$_(getMeasurementUnitTranslationKey(unit))}</option>
								{/each}
							</select>
						</div>
					</div>
				</div>
			</div>
			<div class="step-nav">
				<form method="POST" action="?/skip">
					<button type="submit" class="btn-skip">{$_('onboarding.welcome.skip')}</button>
				</form>
				<span class="step-counter">
					{$_('onboarding.nav.stepOf', { values: { step: 1, total: 2 } })}
				</span>
				<button type="button" class="btn-primary" onclick={next}>
					{$_('onboarding.nav.continueBtn')}
				</button>
			</div>
		{:else}
			<form
				method="POST"
				action="?/complete"
				class="step-form"
				{@attach enhance(() => {
					submitting = true;
					return async ({ update }) => {
						await update();
						submitting = false;
					};
				})}
			>
				<h1 class="step-title">{$_('onboarding.presets.title')}</h1>
				<p class="step-desc">{$_('onboarding.presets.description')}</p>
				{#if presets.length === 0}
					<p class="step-desc">{$_('onboarding.presets.hoursEmpty')}</p>
				{:else}
					<div class="preset-list">
						{#each presets as preset}
							<div class="preset-row">
								<label class="preset-item">
									<div class="preset-text">
										<span class="preset-label">{$_('onboarding.presets.tasks.' + preset.id)}</span>
										<span class="preset-interval">{intervalText(preset.id)}</span>
									</div>
									<Toggle
										bind:checked={
											() => selectedCategories.includes(preset.id),
											(on) =>
												on !== selectedCategories.includes(preset.id) && toggleCategory(preset.id)
										}
										label={$_('onboarding.presets.tasks.' + preset.id)}
									/>
								</label>
								{#if preset.id === 'oil' && selectedCategories.includes('oil')}
									<fieldset class="last-oil">
										<legend class="field-label">
											{$_('onboarding.lastService.title')}
											<span class="optional">{$_('common.optional')}</span>
										</legend>
										<div class="field-row">
											<label class="field">
												<span class="field-label">{$_('onboarding.lastService.date')}</span>
												<input
													bind:value={lastServiceDate}
													type="date"
													class="input"
													max={new Date().toISOString().slice(0, 10)}
												/>
											</label>
											<label class="field">
												<span class="field-label">{lastServiceReadingLabel}</span>
												<input
													bind:value={lastServiceOdo}
													type="number"
													min="0"
													max={odometer ?? undefined}
													inputmode="numeric"
													class="input mono"
													placeholder={String(odometer ?? '')}
												/>
											</label>
										</div>
									</fieldset>
								{/if}
							</div>
						{/each}
					</div>
				{/if}

				<input type="hidden" name="vehicle_type" value={vehicleType} />
				<input type="hidden" name="name" value={`${make.trim()} ${model.trim()}`} />
				<input type="hidden" name="make" value={make} />
				<input type="hidden" name="model" value={model} />
				<input type="hidden" name="year" value={year} />
				<input type="hidden" name="odometer" value={odometer ?? 0} />
				<input type="hidden" name="odometer_unit" value={odometerUnit} />
				<input type="hidden" name="categories" value={selectedCategories.join(',')} />
				{#if lastServiceDate && selectedCategories.includes('oil')}
					<input type="hidden" name="last_service_date" value={lastServiceDate} />
					<input
						type="hidden"
						name="last_service_odometer"
						value={lastServiceOdo || (odometer ?? 0)}
					/>
				{/if}
				{#if form?.error}
					<p class="submit-error" role="alert">
						{typeof form.error === 'string' ? form.error : $_('onboarding.summary.error')}
					</p>
				{/if}
				<div class="step-nav">
					<button type="button" class="btn-back" onclick={() => (step = 1)}>
						{$_('onboarding.nav.back')}
					</button>
					<span class="step-counter">
						{$_('onboarding.nav.stepOf', { values: { step: 2, total: 2 } })}
					</span>
					<button type="submit" class="btn-primary" disabled={submitting}>
						{$_('onboarding.summary.submit')}
					</button>
				</div>
			</form>
		{/if}
	</div>
</div>

<style>
	.onboarding {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		background: var(--bg-subtle);
		padding: var(--space-6) var(--space-4);
		min-height: 100dvh;
	}

	.onboarding-card {
		width: min(520px, calc(100vw - 2rem));
		margin: 2rem auto;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 2rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	/* Shared field styles */
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}
	.field-label {
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--text-muted);
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}
	.optional {
		font-weight: 400;
		color: var(--text-subtle);
	}
	.input {
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border-input);
		border-radius: var(--control-radius);
		background: var(--bg-subtle);
		color: var(--text);
		font-size: max(1rem, 16px);
		font-family: var(--font-sans);
		width: 100%;
		min-width: 0;
	}
	.mono {
		font-family: var(--font-mono);
	}
	.input:focus {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
		border-color: transparent;
	}

	/* Steps */
	.step-title {
		font-size: var(--text-xl);
		font-weight: 600;
		color: var(--text);
		margin: 0;
	}
	.step-desc {
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin: 0;
		line-height: var(--leading-base);
	}

	/* Type selector */

	/* Form fields */
	.type-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.type-chip {
		min-height: 40px;
		padding: 0.5rem 0.875rem;
		border: 1px solid var(--border-input);
		border-radius: 10px;
		background: var(--bg);
		color: var(--text-muted);
		font-size: var(--text-sm);
		font-weight: 500;
		cursor: pointer;
	}
	.type-chip:hover {
		border-color: var(--border-strong);
		color: var(--text);
	}
	.type-chip[aria-checked='true'] {
		border-color: var(--accent);
		background: var(--accent-subtle);
		color: var(--accent);
	}
	.type-chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.odo-input-row .input:first-child {
		flex: 1;
		min-width: 0;
	}
	.form-fields {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.field-row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.75rem;
	}

	/* Odometer */
	.odo-input-row {
		display: flex;
		align-items: stretch;
		gap: 0.75rem;
	}
	.unit-select {
		flex-shrink: 0;
		width: 5.5rem;
		cursor: pointer;
	}

	/* Presets */
	.preset-list {
		display: flex;
		flex-direction: column;
	}
	.preset-row {
		border-bottom: 1px solid var(--border);
	}
	.preset-row:last-child {
		border-bottom: none;
	}
	.preset-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.75rem 0;
		cursor: pointer;
	}
	.last-oil {
		margin: 0 0 0.875rem;
		padding: 0;
		border: none;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.last-oil legend {
		padding: 0;
		margin-bottom: 0.5rem;
	}
	.step-form {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}
	.preset-text {
		display: flex;
		flex-direction: column;
		gap: 0.125rem;
	}
	.preset-label {
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--text);
	}
	.preset-interval {
		font-size: 0.75rem;
		color: var(--text-subtle);
	}

	.submit-error {
		font-size: var(--text-sm);
		color: var(--status-overdue);
		line-height: var(--leading-base);
		margin: 0;
	}

	/* Navigation */
	.step-nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-top: 0.5rem;
		border-top: 1px solid var(--border);
	}
	.step-counter {
		font-size: 0.8125rem;
		color: var(--text-subtle);
	}
	.btn-back {
		background: none;
		border: none;
		cursor: pointer;
		font-size: 0.875rem;
		color: var(--text-muted);
		padding: 0.5rem;
	}
	.btn-back:hover {
		color: var(--text);
	}
	.btn-skip {
		background: none;
		border: none;
		cursor: pointer;
		font-size: 0.875rem;
		color: var(--text-subtle);
		text-decoration: underline;
		padding: 0;
	}

	/* Buttons */
	.btn-primary {
		padding: 0.5rem 1.25rem;
		background: var(--accent);
		color: var(--accent-fg);
		border: none;
		border-radius: var(--control-radius);
		font-size: 0.875rem;
		font-weight: 500;
		cursor: pointer;
	}
	.btn-primary:hover:not(:disabled) {
		background: var(--accent-hover);
	}
	.btn-primary:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	@media (max-width: 480px) {
		.onboarding-card {
			margin: 1rem auto;
			padding: 0.5rem 0 1.5rem;
			background: none;
			border: none;
			border-radius: 0;
		}
		.step-nav .btn-primary {
			min-height: var(--field-h);
			font-size: var(--text-base);
		}
		.btn-skip,
		.btn-back {
			min-height: 44px;
		}
		.field-row {
			grid-template-columns: 1fr;
		}
	}
</style>
