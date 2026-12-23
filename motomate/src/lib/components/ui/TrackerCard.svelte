<script lang="ts">
	import {
		formatMeasurement,
		formatDateShort,
		formatCurrency,
		formatYearMonth
	} from '#lib/utils/format.js';
	import { _, waitLocale } from '#lib/i18n/index.js';
	import { getMeasurementUnitTranslationKey } from '#lib/utils/measurement.js';
	import type { MeasurementUnit } from '#lib/utils/measurement.js';

	type ServiceLog = {
		id: string;
		performed_at: string;
		odometer_at_service: number;
		measurement_at_service?: number | null;
		measurement_unit?: string | null;
		cost_cents: number | null;
		currency: string;
		notes: string | null;
		remark: string | null;
		is_reminder: boolean;
		created_at: string;
	};

	let {
		tracker,
		vehicleUnit,
		locale,
		serviceLogs = [],
		forecastMode = false,
		forecastData = null,
		forecastDateEstimate = null,
		monthsOfUsage = 0,
		isLogging = false,
		isRecentlyLogged = false,
		showHistory = false,
		isMenuOpen = false,
		onlogclick,
		onhistoryclick,
		onoptionsclick
	}: {
		tracker: {
			id: string;
			template: {
				name: string;
				interval_km?: number | null;
				interval_measurement?: number | null;
				interval_unit?: string | null;
				interval_months?: number | null;
			};
			status: 'ok' | 'due' | 'overdue';
			next_due_odometer?: number | null;
			next_due_measurement?: number | null;
			next_due_at?: string | null;
			last_done_at?: string | null;
			last_done_odometer?: number | null;
			last_done_measurement?: number | null;
			reminder_only?: boolean;
		};
		vehicleUnit: string;
		locale: string;
		serviceLogs?: ServiceLog[];
		forecastMode?: boolean;
		forecastData?: { odometer: number | null; monthsUntil: number | null } | null;
		forecastDateEstimate?: string | null;
		monthsOfUsage?: number;
		isLogging?: boolean;
		isRecentlyLogged?: boolean;
		showHistory?: boolean;
		isMenuOpen?: boolean;
		onlogclick?: (id: string) => void;
		onhistoryclick?: (id: string) => void;
		onoptionsclick?: (id: string) => void;
	} = $props();

	$effect(() => {
		waitLocale();
	});

	function tl(unit: string) {
		return $_(getMeasurementUnitTranslationKey(unit as MeasurementUnit));
	}

	function formatInterval() {
		const t = tracker.template;
		const parts: string[] = [];
		const intervalValue = t.interval_measurement ?? t.interval_km;
		const intervalUnit = tl(t.interval_unit ?? vehicleUnit);
		if (intervalValue) parts.push(formatMeasurement(intervalValue, intervalUnit, locale));
		if (t.interval_months) parts.push(`${t.interval_months} ${$_('common.months')}`);
		const sep = ` ${$_('common.or')} `;
		return parts.join(sep);
	}

	const interval = $derived(formatInterval());

	function nextInfo() {
		const parts: string[] = [];
		const nextDueValue = tracker.next_due_measurement ?? tracker.next_due_odometer;
		const nextDueUnit = tl(tracker.template.interval_unit ?? vehicleUnit);
		if (nextDueValue) parts.push(formatMeasurement(nextDueValue, nextDueUnit, locale));
		if (tracker.next_due_at) parts.push(formatDateShort(tracker.next_due_at, locale));
		return parts.join(' · ') || $_('maintenance.tracker.notScheduled');
	}

	function lastInfo() {
		const parts: string[] = [];
		if (tracker.last_done_at) parts.push(formatDateShort(tracker.last_done_at, locale));
		const lastDoneValue = tracker.last_done_measurement ?? tracker.last_done_odometer;
		const lastDoneUnit = tl(tracker.template.interval_unit ?? vehicleUnit);
		if (lastDoneValue) parts.push(formatMeasurement(lastDoneValue, lastDoneUnit, locale));
		return parts.join(' · ');
	}

	const historyGrouped = $derived.by(() => {
		const map = new Map<string, ServiceLog[]>();
		for (const log of serviceLogs) {
			const key = log.performed_at.slice(0, 7);
			if (!map.has(key)) map.set(key, []);
			map.get(key)!.push(log);
		}
		return [...map.entries()];
	});
</script>

<div
	class={[
		'tracker-card',
		{
			'tracker-card--due': tracker.status === 'due',
			'tracker-card--overdue': tracker.status === 'overdue',
			'tracker-card--logged': isRecentlyLogged
		}
	]}
>
	<div class="tracker-main">
		<div class="tracker-info">
			<div class="tracker-name">
				{tracker.template.name}
				{#if tracker.status === 'due' || tracker.status === 'overdue'}
					<span class="status-label status-label--{tracker.status}">
						{$_('maintenance.tracker.status.' + tracker.status)}
					</span>
				{/if}
				{#if tracker.reminder_only}
					<span class="chip chip-label reminder-badge">
						{$_('maintenance.tracker.reminderBadge')}
					</span>
				{/if}
			</div>
			<div class="tracker-meta">
				{#if interval}
					<span>{$_('maintenance.tracker.every', { values: { interval } })}</span>
				{/if}
				{#if !forecastMode && (tracker.next_due_measurement || tracker.next_due_odometer || tracker.next_due_at)}
					<span>{$_('maintenance.tracker.next', { values: { info: nextInfo() } })}</span>
				{/if}
				{#if forecastMode}
					{#if forecastData?.odometer}
						<span class="forecast-info">
							{$_('maintenance.forecast.estimated')}
							{formatMeasurement(forecastData.odometer, tl(vehicleUnit), locale)}
							{#if forecastData.monthsUntil !== null && forecastData.monthsUntil > 0}
								<span class="forecast-when">
									· {$_('maintenance.forecast.inMonths', {
										values: { months: forecastData.monthsUntil }
									})}
								</span>
							{:else if forecastData.monthsUntil === 0}
								<span class="forecast-when forecast-when--due">
									{$_('maintenance.forecast.dueSoon')}
								</span>
							{/if}
							{#if monthsOfUsage >= 5}
								<span class="forecast-confidence">
									{$_('maintenance.forecast.basedOnUsage', { values: { months: monthsOfUsage } })}
								</span>
							{:else}
								<span class="forecast-confidence">
									{$_('maintenance.forecast.insufficientData')}
								</span>
							{/if}
						</span>
					{:else if forecastDateEstimate}
						<span class="forecast-info">
							{$_('maintenance.forecast.estimatedDate', { values: { date: forecastDateEstimate } })}
						</span>
					{/if}
				{/if}
			</div>
			{#if !forecastMode && tracker.last_done_at}
				<div class="tracker-last">
					<span>{$_('maintenance.tracker.last', { values: { info: lastInfo() } })}</span>
				</div>
			{/if}
		</div>
		<div class="tracker-actions">
			{#if tracker.status !== 'ok'}
				<button
					class={['log-btn', { 'log-btn--active': isLogging }]}
					onclick={(e) => {
						e.stopPropagation();
						onlogclick?.(tracker.id);
					}}
				>
					{isLogging ? $_('common.cancel') : $_('maintenance.tracker.logNow')}
				</button>
			{/if}
			{#if serviceLogs.length > 0}
				<button
					class="history-btn"
					aria-label={$_('maintenance.tracker.historyCount', {
						values: { count: serviceLogs.length }
					})}
					onclick={(e) => {
						e.stopPropagation();
						onhistoryclick?.(tracker.id);
					}}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
					>
						<circle cx="12" cy="12" r="10" />
						<polyline points="12,6 12,12 16,14" />
					</svg>
					{serviceLogs.length}
				</button>
			{/if}
			{#if onoptionsclick}
				<button
					class="options-btn"
					onclick={(e) => {
						e.stopPropagation();
						onoptionsclick!(tracker.id);
					}}
					aria-label={$_('vehicle.trackerOptions')}
					aria-haspopup="menu"
					aria-expanded={isMenuOpen ?? false}
				>
					⋮
				</button>
			{/if}
		</div>
	</div>

	{#if showHistory && serviceLogs.length > 0}
		<div class="tracker-history">
			{#each historyGrouped as [yearMonth, logs]}
				<div class="history-month">
					<div class="history-month-label">
						<span class="history-month-name">{formatYearMonth(yearMonth, locale)}</span>
						<span class="history-month-line"></span>
					</div>
					{#each logs as log}
						<div class={['history-entry', { 'history-entry--reminder': log.is_reminder }]}>
							<span class={['history-dot', { 'history-dot--reminder': log.is_reminder }]}></span>
							<span class="history-title">
								{log.is_reminder ? $_('maintenance.tracker.reminderBadge') : tracker.template.name}
							</span>
							<span class="history-meta">
								{formatDateShort(log.performed_at, locale)} · {formatMeasurement(
									log.measurement_at_service ?? log.odometer_at_service,
									tl(log.measurement_unit ?? vehicleUnit),
									locale
								)}
								{#if log.cost_cents && !log.is_reminder}
									<span class="history-cost">
										· {formatCurrency(log.cost_cents, log.currency, locale)}
									</span>
								{/if}
							</span>
						</div>
					{/each}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.tracker-card {
		position: relative;
		padding: 0.875rem 0;
		background: var(--bg);
	}
	.tracker-card::before {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--bg-subtle);
		opacity: 0;
		transition: opacity 0.15s cubic-bezier(0.25, 1, 0.5, 1);
		pointer-events: none;
	}
	.tracker-card--due::before {
		background: color-mix(in srgb, var(--status-due) 4%, var(--bg-subtle));
	}
	.tracker-card--overdue::before {
		background: color-mix(in srgb, var(--status-overdue) 4%, var(--bg-subtle));
	}
	.tracker-card:hover::before {
		opacity: 1;
	}
	/* Log success flash; border animates directly (3px strip, cheap), tint via ::after opacity */
	.tracker-card::after {
		content: '';
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--status-ok) 10%, var(--bg));
		opacity: 0;
		pointer-events: none;
	}
	.tracker-card--logged::after {
		animation: log-success-fade 1.6s cubic-bezier(0.25, 1, 0.5, 1) forwards;
	}
	@keyframes log-success-fade {
		0% {
			opacity: 1;
		}
		55% {
			opacity: 0.5;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tracker-card--logged,
		.tracker-card--logged::after {
			animation: none;
		}
	}

	.tracker-main {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: flex-start;
		gap: 1rem;
	}
	.tracker-info {
		flex: 1;
		min-width: 0;
	}

	.tracker-name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 0.5rem;
		font-size: var(--text-lg);
		font-weight: 500;
		color: var(--text);
		transition: color 0.15s;
	}
	.tracker-card:has(.history-btn:hover) .tracker-name {
		color: var(--accent);
	}
	.status-label {
		font-size: var(--text-sm);
		font-weight: 500;
	}
	.status-label--due {
		color: var(--status-due);
	}
	.status-label--overdue {
		color: var(--status-overdue);
	}
	.reminder-badge {
		vertical-align: middle;
		margin-left: 0.4rem;
	}
	.tracker-meta {
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin-top: 0.125rem;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	.tracker-meta > span + span::before {
		content: '·';
		margin-right: 0.25rem;
		color: var(--text-subtle);
	}
	.tracker-last {
		font-size: var(--text-xs);
		color: var(--text-subtle);
		margin-top: 0.25rem;
	}
	.tracker-actions {
		display: grid;
		grid-template-columns: auto 4rem;
		grid-auto-columns: auto;
		align-items: center;
		justify-items: end;
		align-self: center;
		gap: 0.5rem;
		flex-shrink: 0;
	}
	.tracker-actions > :global(*) {
		grid-row: 1;
	}
	.log-btn {
		grid-column: 1;
	}
	.history-btn {
		grid-column: 2;
		justify-self: stretch;
		justify-content: center;
	}
	.options-btn {
		grid-column: 3;
	}

	.history-btn {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.375rem 0.625rem;
		min-height: var(--control-h);
		font-size: var(--text-sm);
		font-weight: 500;
		background: none;
		border: 1px solid var(--border);
		border-radius: var(--control-radius);
		cursor: pointer;
		color: var(--text-subtle);
		transition:
			border-color 0.15s,
			color 0.15s;
	}
	.history-btn:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	.history-btn svg {
		opacity: 0.7;
	}

	.log-btn {
		flex-shrink: 0;
		padding: 0.375rem 0.75rem;
		min-height: var(--control-h);
		font-size: var(--text-sm);
		font-weight: 500;
		background: none;
		border: 1px solid var(--border);
		border-radius: var(--control-radius);
		cursor: pointer;
		color: var(--text-muted);
		white-space: nowrap;
		transition:
			border-color 0.15s cubic-bezier(0.25, 1, 0.5, 1),
			color 0.15s cubic-bezier(0.25, 1, 0.5, 1);
	}
	.log-btn:hover {
		border-color: var(--accent);
		color: var(--accent);
	}
	.log-btn--active {
		border-color: var(--border-strong);
		color: var(--text-subtle);
	}

	.tracker-card--due .log-btn {
		color: var(--status-due);
		border-color: color-mix(in srgb, var(--status-due) 50%, var(--border));
	}
	.tracker-card--overdue .log-btn {
		color: var(--status-overdue);
		border-color: color-mix(in srgb, var(--status-overdue) 50%, var(--border));
	}
	.tracker-card .log-btn.log-btn--active {
		color: var(--text-muted);
		border-color: var(--border-strong);
	}
	.tracker-card--due .log-btn:hover {
		border-color: var(--status-due);
	}
	.tracker-card--overdue .log-btn:hover {
		border-color: var(--status-overdue);
	}

	.options-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--control-icon);
		height: var(--control-icon);
		flex-shrink: 0;
		background: none;
		border: 1px solid transparent;
		border-radius: var(--control-radius);
		color: var(--text-subtle);
		font-size: 1rem;
		cursor: pointer;
		line-height: 1;
		opacity: 0;
		transition:
			opacity 0.15s,
			background 0.15s,
			border-color 0.15s;
	}
	.tracker-card:hover .options-btn,
	.options-btn:focus {
		opacity: 1;
	}
	@media (max-width: 480px) {
		.options-btn {
			opacity: 1;
		}
	}
	.options-btn:hover {
		background: var(--bg-muted);
		border-color: var(--border);
		color: var(--text);
	}

	/* Forecast mode */
	.forecast-info {
		color: var(--text-muted);
	}
	.forecast-when {
		color: var(--text-muted);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.forecast-when--due {
		color: var(--status-due);
	}
	.forecast-confidence {
		color: var(--text-subtle);
		font-size: var(--text-xs);
		margin-left: 0.25rem;
	}

	/* History section */
	.tracker-history {
		position: relative;
		z-index: 2;
		margin-top: 0.75rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--border);
	}
	.history-month {
		margin-bottom: var(--space-4);
	}
	.history-month-label {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-bottom: var(--space-2);
	}
	.history-month:first-child .history-month-line {
		display: none;
	}
	.history-month-name {
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--text-subtle);
		flex-shrink: 0;
	}
	.history-month-line {
		flex: 1;
		height: 1px;
		background: var(--border);
	}
	.history-month:first-child .history-month-line {
		display: none;
	}
	.history-entry {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		padding: 0.875rem 0;
		padding-left: 0.5rem;
		border-bottom: 1px solid var(--border);
	}
	.history-entry:first-child {
		border-top: 1px solid var(--border);
	}
	.history-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-subtle);
		flex-shrink: 0;
		margin-top: 0.35rem;
	}
	.history-dot--reminder {
		background: none;
		border: 1.5px solid var(--text-subtle);
	}
	.history-entry--reminder .history-title {
		color: var(--text-muted);
		font-weight: 400;
		text-transform: capitalize;
	}
	.history-title {
		font-size: var(--text-base);
		font-weight: 500;
		color: var(--text);
	}
	.history-meta {
		font-size: var(--text-sm);
		color: var(--text-muted);
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 540px) {
		.tracker-card--due .tracker-main,
		.tracker-card--overdue .tracker-main {
			flex-direction: column;
			gap: 0.625rem;
		}
		.tracker-card--due .tracker-actions,
		.tracker-card--overdue .tracker-actions {
			align-self: stretch;
		}
		.tracker-card--due .tracker-actions,
		.tracker-card--overdue .tracker-actions {
			grid-template-columns: 1fr 4rem auto;
		}
		.tracker-card--due .log-btn,
		.tracker-card--overdue .log-btn {
			justify-self: stretch;
		}
	}

	.history-cost {
		color: var(--text-subtle);
	}
	.history-month-name::first-letter {
		text-transform: uppercase;
	}
</style>
