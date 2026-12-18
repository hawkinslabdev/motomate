<script lang="ts">
	import type { PageData } from './$types';
	import { tick, untrack } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { formatCurrency, formatMoneyTotal, formatNumber } from '#lib/utils/format.js';
	import { primaryCurrency, totalByCurrency } from '#lib/utils/money.js';
	import { createPrefsSync } from '#lib/utils/prefs-sync.js';
	import {
		cleanReadings,
		monthRange,
		monthStart,
		monthlyDistance,
		monthlyOdometer,
		shiftMonth
	} from '#lib/utils/mileage.js';
	import { _ } from '#lib/i18n/index.js';
	import LineChart from '#lib/components/charts/LineChart.svelte';
	import BarChart from '#lib/components/charts/BarChart.svelte';
	import ViewToggle from '#lib/components/ui/ViewToggle.svelte';
	import MaintenanceReportModal from '#lib/components/vehicle/MaintenanceReportModal.svelte';
	import VehicleAvatar from '#lib/components/ui/VehicleAvatar.svelte';

	let { data }: { data: PageData } = $props();

	const locale = $derived(data.formatLocale);
	const currency = $derived(data.user.settings?.currency ?? 'EUR');

	let selectedVehicleId = $state<string>(untrack(() => data.page_prefs?.vehicleId ?? 'all'));
	let timeRange = $state<'6m' | '1y' | '2y' | 'all'>(
		untrack(() => data.page_prefs?.timeRange ?? '1y')
	);
	let mileageMode = $state<'odometer' | 'delta'>(
		untrack(() => data.page_prefs?.mileageMode ?? 'delta')
	);
	let costMode = $state<'monthly' | 'cumulative'>(
		untrack(() => data.page_prefs?.costMode ?? 'monthly')
	);
	let showServiceEvents = $state<boolean>(
		untrack(() => data.page_prefs?.showServiceEvents ?? true)
	);

	$effect(() => {
		const vParam = page.url.searchParams.get('v');
		if (vParam && data.vehicles.some((v) => v.id === vParam)) {
			selectedVehicleId = vParam;
			tick().then(() => {
				pillGroupEl
					?.querySelector(`[data-vehicle-id="${vParam}"]`)
					?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
			});
		}
	});

	const selectedVehicle = $derived(data.vehicles.find((v) => v.id === selectedVehicleId) ?? null);

	const currentYm = new Date().toISOString().slice(0, 7);

	const inScope = (vehicleId: string) =>
		selectedVehicleId === 'all' || vehicleId === selectedVehicleId;

	const scopedOdo = $derived(data.odometerLogs.filter((l) => inScope(l.vehicle_id)));

	const startYm = $derived.by(() => {
		if (timeRange !== 'all') {
			const d = new Date();
			d.setUTCDate(1);
			d.setUTCMonth(d.getUTCMonth() - (timeRange === '6m' ? 5 : timeRange === '1y' ? 11 : 23));
			return d.toISOString().slice(0, 7);
		}
		const dates = [
			...scopedOdo.map((l) => l.recorded_at),
			...data.expenses.filter((t) => inScope(t.vehicle_id)).map((t) => t.performed_at)
		];
		return dates.length ? dates.reduce((a, b) => (a < b ? a : b)).slice(0, 7) : currentYm;
	});

	const months = $derived(monthRange(startYm, currentYm));
	const rangeStart = $derived(startYm + '-01');

	const filteredFinance = $derived(
		data.expenses
			.filter((t) => inScope(t.vehicle_id) && t.performed_at >= rangeStart)
			.sort((a, b) => a.performed_at.localeCompare(b.performed_at))
	);
	const filteredServices = $derived(
		data.serviceLogs.filter((s) => inScope(s.vehicle_id) && s.performed_at >= rangeStart)
	);

	const unitByVehicle = $derived(new Map(data.vehicles.map((v) => [v.id, v.odometer_unit])));

	const odometerUnit = $derived.by(() => {
		if (selectedVehicle) return selectedVehicle.odometer_unit;
		const units = new Set(data.vehicles.map((v) => v.odometer_unit));
		return units.size === 1 ? [...units][0] : 'km';
	});

	const readingsByVehicle = $derived.by(() => {
		const byVehicle = new Map<string, typeof scopedOdo>();
		for (const l of scopedOdo) {
			const unit = unitByVehicle.get(l.vehicle_id);
			if ((unit === 'h') !== (odometerUnit === 'h')) continue;
			const odometer = unit === 'mi' && odometerUnit === 'km' ? l.odometer * 1.609344 : l.odometer;
			byVehicle.set(l.vehicle_id, [...(byVehicle.get(l.vehicle_id) ?? []), { ...l, odometer }]);
		}
		return [...byVehicle.values()].map(cleanReadings);
	});

	const monthlyKm = $derived.by(() => {
		const sum = months.map(() => 0);
		for (const points of readingsByVehicle) {
			monthlyDistance(points, months).forEach((v, i) => (sum[i] += v));
		}
		return sum;
	});

	const mileagePoints = $derived.by(() => {
		if (mileageMode === 'delta') {
			return months.map((label, i) => ({ label, value: monthlyKm[i] }));
		}
		const perVehicle = readingsByVehicle.map((points) => monthlyOdometer(points, months));
		return months
			.map((label, i) => {
				const values = perVehicle.map((v) => v[i]).filter((v): v is number => v !== null);
				return values.length ? { label, value: values.reduce((s, v) => s + v, 0) } : null;
			})
			.filter((p): p is { label: string; value: number } => p !== null);
	});

	const hasMileage = $derived(readingsByVehicle.some((points) => points.length >= 2));

	const totalCostMoney = $derived(
		totalByCurrency(
			filteredFinance.map((t) => ({ amountCents: t.amount_cents, currency: t.currency })),
			currency
		)
	);

	// Charts plot a single currency; prefer the profile currency, else the largest subtotal
	const costCurrency = $derived(primaryCurrency(totalCostMoney, currency));

	const excludedTotals = $derived(
		totalCostMoney.mixed ? totalCostMoney.subtotals.filter((s) => s.currency !== costCurrency) : []
	);

	const chartEntries = $derived(
		filteredFinance.filter((t) => (t.currency || currency) === costCurrency)
	);

	const chartCents = $derived(chartEntries.reduce((s, t) => s + t.amount_cents, 0));

	const costPoints = $derived.by(() => {
		if (chartEntries.length === 0) return [];
		const byMonth = new Map<string, number>();
		for (const t of chartEntries) {
			const ym = t.performed_at.slice(0, 7);
			byMonth.set(ym, (byMonth.get(ym) ?? 0) + t.amount_cents);
		}
		let running = 0;
		return months.map((label) => {
			const value = (byMonth.get(label) ?? 0) / 100;
			running += value;
			return { label, value: costMode === 'monthly' ? value : running };
		});
	});

	const costByCategory = $derived.by(() => {
		const byCategory = new Map<string, { cents: number; count: number }>();
		for (const t of chartEntries) {
			const row = byCategory.get(t.category) ?? { cents: 0, count: 0 };
			byCategory.set(t.category, { cents: row.cents + t.amount_cents, count: row.count + 1 });
		}
		return [...byCategory.entries()]
			.map(([category, { cents, count }]) => ({
				category,
				cents,
				count,
				share: chartCents ? cents / chartCents : 0
			}))
			.sort((a, b) => b.cents - a.cents);
	});

	const totalKm = $derived(hasMileage ? monthlyKm.reduce((s, v) => s + v, 0) : null);

	const avgKmPerMonth = $derived(totalKm === null ? null : totalKm / months.length);

	const costPerKm = $derived(totalKm && chartCents ? chartCents / totalKm : null);

	const totalCost = $derived(filteredFinance.reduce((s, t) => s + t.amount_cents, 0));

	const prevMonths = $derived(
		timeRange === 'all'
			? []
			: monthRange(shiftMonth(startYm, -months.length), shiftMonth(startYm, -1))
	);

	const prevKm = $derived.by(() => {
		if (prevMonths.length === 0) return null;
		const tracked = readingsByVehicle.filter(
			(points) => points.length && points[0].t < monthStart(startYm)
		);
		if (tracked.length === 0) return null;
		return tracked
			.flatMap((points) => monthlyDistance(points, prevMonths))
			.reduce((s, v) => s + v, 0);
	});

	const prevCents = $derived.by(() => {
		if (prevMonths.length === 0) return null;
		const prevStart = prevMonths[0] + '-01';
		const entries = data.expenses.filter(
			(t) =>
				inScope(t.vehicle_id) &&
				(t.currency || currency) === costCurrency &&
				t.performed_at >= prevStart &&
				t.performed_at < rangeStart
		);
		return entries.length ? entries.reduce((s, t) => s + t.amount_cents, 0) : null;
	});

	const serviceEventMarkers = $derived.by(() => {
		if (!showServiceEvents) return [];
		const seen = new Set<string>();
		return filteredServices
			.map((s) => ({ label: s.performed_at.slice(0, 7), title: s.notes ?? '' }))
			.filter((e) => {
				if (seen.has(e.label)) return false;
				seen.add(e.label);
				return true;
			});
	});

	let showReportModal = $state(false);

	const pageSummary = $derived(
		totalKm !== null || totalCost > 0
			? $_('insights.summary', {
					values: {
						km: formatNumber(Math.round(totalKm ?? 0), locale) + ' ' + odometerUnit,
						cost: formatMoneyTotal(totalCostMoney, locale)
					}
				})
			: $_('insights.subtitle')
	);

	const mileageFormatter = $derived.by(() => {
		return (v: number) => formatNumber(Math.round(v), locale) + ' ' + odometerUnit;
	});

	const costFormatter = $derived.by(
		() => (v: number) => formatCurrency(Math.round(v * 100), costCurrency, locale)
	);

	function drillDownCost(label: string) {
		if (selectedVehicleId !== 'all') {
			goto('/vehicles/' + selectedVehicleId + '/finance');
			return;
		}
		const txInMonth = chartEntries.filter((t) => t.performed_at.startsWith(label));
		if (txInMonth.length > 0) selectedVehicleId = txInMonth[0].vehicle_id;
	}

	let pillGroupEl: HTMLDivElement | undefined;
	let dragOrigin: { x: number; scrollLeft: number } | null = null;
	let dragged = false;

	function onPillMouseDown(e: MouseEvent) {
		const el = e.currentTarget as HTMLDivElement;
		if (el.scrollWidth <= el.clientWidth) return;
		dragOrigin = { x: e.clientX, scrollLeft: el.scrollLeft };
		dragged = false;
		window.addEventListener('mousemove', onPillMouseMove);
		window.addEventListener('mouseup', onPillMouseUp);
	}

	function onPillMouseMove(e: MouseEvent) {
		if (!dragOrigin || !pillGroupEl) return;
		const dx = e.clientX - dragOrigin.x;
		if (Math.abs(dx) > 4) dragged = true;
		pillGroupEl.scrollLeft = dragOrigin.scrollLeft - dx;
	}

	function onPillMouseUp() {
		dragOrigin = null;
		window.removeEventListener('mousemove', onPillMouseMove);
		window.removeEventListener('mouseup', onPillMouseUp);
	}

	function guardPillClick(e: MouseEvent) {
		if (dragged) {
			e.preventDefault();
			e.stopPropagation();
			dragged = false;
		}
	}

	function selectVehicle(id: string, e: MouseEvent) {
		selectedVehicleId = id;
		(e.currentTarget as HTMLElement).scrollIntoView({
			behavior: 'smooth',
			block: 'nearest',
			inline: 'nearest'
		});
	}

	const prefsSync = createPrefsSync('insights');
	let _firstRun = true;

	beforeNavigate(({ shallow, type }) => {
		if (shallow && type === 'goto') return;

		return prefsSync.flush();
	});

	$effect(() => {
		void [selectedVehicleId, timeRange, mileageMode, costMode, showServiceEvents];
		if (_firstRun) {
			_firstRun = false;
			return;
		}
		prefsSync.schedule({
			vehicleId: selectedVehicleId,
			timeRange,
			mileageMode,
			costMode,
			showServiceEvents
		});
	});
</script>

<svelte:head>
	<title>{$_('insights.title')} · MotoMate</title>
</svelte:head>

<div class="insights-page">
	<div class="page-header">
		{#if selectedVehicle}
			<div class="page-header-vehicle">
				<VehicleAvatar vehicle={selectedVehicle} size={56} class="page-header-avatar" />
				<div>
					<div class="page-title-row">
						<h1 class="page-title">{selectedVehicle.name}</h1>
						<a
							href="/vehicles/{selectedVehicle.id}"
							class="vehicle-page-link"
							aria-label={$_('common.open')}
							data-tooltip={$_('common.open')}
						>
							<svg
								width="14"
								height="14"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M7 17L17 7"></path>
								<path d="M7 7h10v10"></path>
							</svg>
						</a>
					</div>
					<p class="page-sub">{pageSummary}</p>
				</div>
			</div>
		{:else}
			<div>
				<h1 class="page-title">{$_('insights.title')}</h1>
				<p class="page-sub">{pageSummary}</p>
			</div>
		{/if}
		{#if selectedVehicle}
			<div class="page-actions">
				<button
					type="button"
					class="report-btn"
					aria-label={$_('vehicle.edit.settings.report.title')}
					data-tooltip={$_('vehicle.edit.settings.report.title')}
					onclick={() => (showReportModal = true)}
				>
					<svg
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M12 4v11"></path>
						<path d="M7 10l5 5 5-5"></path>
						<path d="M5 20h14"></path>
					</svg>
				</button>
			</div>
		{/if}
	</div>

	<div class="insights-controls">
		<div
			class="pill-group"
			role="toolbar"
			tabindex="-1"
			onwheel={(e) => {
				const el = e.currentTarget;
				if (el.scrollWidth <= el.clientWidth) return;
				if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
					e.preventDefault();
					el.scrollLeft += e.deltaY;
				}
			}}
			bind:this={pillGroupEl}
			onmousedown={onPillMouseDown}
			onclickcapture={guardPillClick}
		>
			<button
				class="pill"
				class:pill--active={selectedVehicleId === 'all'}
				data-vehicle-id="all"
				onclick={(e) => selectVehicle('all', e)}
			>
				{$_('insights.vehicles.all')}
			</button>
			{#each data.vehicles as v (v.id)}
				<button
					class="pill"
					class:pill--active={selectedVehicleId === v.id}
					data-vehicle-id={v.id}
					onclick={(e) => selectVehicle(v.id, e)}
				>
					<VehicleAvatar vehicle={v} size={18} />
					{v.name}
				</button>
			{/each}
		</div>

		<ViewToggle
			options={[
				{ value: '6m', label: $_('insights.timeRange.6m') },
				{ value: '1y', label: $_('insights.timeRange.1y') },
				{ value: '2y', label: $_('insights.timeRange.2y') },
				{ value: 'all', label: $_('insights.timeRange.all') }
			]}
			value={timeRange}
			onchange={(v) => (timeRange = v as typeof timeRange)}
		/>
	</div>

	<div class="chart-card">
		<div class="chart-card-header">
			<div class="chart-card-title-group">
				<h2 class="chart-title">{$_('insights.mileage.title')}</h2>
				{#if totalKm !== null}
					<span class="chart-stat mono">{mileageFormatter(Math.round(totalKm))}</span>
				{/if}
			</div>
			<div class="chart-card-controls">
				<ViewToggle
					options={[
						{ value: 'delta', label: $_('insights.mileage.modDelta') },
						{ value: 'odometer', label: $_('insights.mileage.modOdometer') }
					]}
					value={mileageMode}
					onchange={(v) => (mileageMode = v as typeof mileageMode)}
				/>
				<label class="events-toggle">
					<input type="checkbox" bind:checked={showServiceEvents} class="events-checkbox" />
					<span class="events-label">{$_('insights.mileage.showServices')}</span>
				</label>
			</div>
		</div>
		{#if selectedVehicleId === 'all' && mileageMode === 'odometer' && data.vehicles.length > 1}
			<p class="chart-note">{$_('insights.mileage.allFleetNote')}</p>
		{/if}
		{#if totalKm !== null && avgKmPerMonth !== null && totalKm > 0}
			<p class="chart-summary">
				{prevKm !== null && Math.round(totalKm - prevKm) !== 0
					? $_('insights.mileage.summaryCompared', {
							values: {
								km: mileageFormatter(totalKm),
								avg: mileageFormatter(avgKmPerMonth),
								diff: mileageFormatter(Math.abs(totalKm - prevKm)),
								direction: totalKm > prevKm ? 'more' : 'less',
								range: timeRange
							}
						})
					: $_('insights.mileage.summary', {
							values: { km: mileageFormatter(totalKm), avg: mileageFormatter(avgKmPerMonth) }
						})}
			</p>
		{/if}
		{#if !hasMileage || mileagePoints.length < 2}
			<div class="chart-empty">
				<p class="chart-empty-title">{$_('insights.empty.title')}</p>
				<p class="chart-empty-desc">{$_('insights.empty.mileage')}</p>
			</div>
		{:else}
			<div class="chart-wrap">
				<LineChart
					points={mileagePoints}
					fromZero={mileageMode === 'delta'}
					events={serviceEventMarkers}
					formatValue={mileageFormatter}
					{locale}
					oneventclick={selectedVehicleId !== 'all'
						? () => goto('/vehicles/' + selectedVehicleId + '/maintenance')
						: undefined}
					viewLogLabel={selectedVehicleId !== 'all' ? $_('insights.mileage.viewLog') : undefined}
				/>
			</div>
		{/if}
	</div>

	<div class="chart-card">
		<div class="chart-card-header">
			<div class="chart-card-title-group">
				<h2 class="chart-title">{$_('insights.costs.title')}</h2>
				{#if totalCost > 0}
					<span class="chart-stat mono">{formatMoneyTotal(totalCostMoney, locale)}</span>
				{/if}
			</div>
			<ViewToggle
				options={[
					{ value: 'monthly', label: $_('insights.costs.modMonthly') },
					{ value: 'cumulative', label: $_('insights.costs.modCumulative') }
				]}
				value={costMode}
				onchange={(v) => (costMode = v as typeof costMode)}
			/>
		</div>
		{#if excludedTotals.length > 0}
			<p class="chart-note">
				{$_('insights.costs.currencyNote', {
					values: {
						currency: costCurrency,
						excluded: excludedTotals
							.map((s) => formatCurrency(s.cents, s.currency, locale))
							.join(' · ')
					}
				})}
			</p>
		{/if}
		{#if chartCents > 0}
			<p class="chart-summary">
				{$_(
					prevCents !== null && prevCents !== chartCents
						? 'insights.costs.summaryCompared'
						: 'insights.costs.summary',
					{
						values: {
							cost: formatCurrency(chartCents, costCurrency, locale),
							distance: costPerKm !== null ? 'yes' : 'no',
							perKm:
								costPerKm !== null
									? formatCurrency(Math.round(costPerKm), costCurrency, locale)
									: '',
							unit: odometerUnit,
							diff: formatCurrency(Math.abs(chartCents - (prevCents ?? 0)), costCurrency, locale),
							direction: chartCents > (prevCents ?? 0) ? 'more' : 'less',
							range: timeRange
						}
					}
				)}
			</p>
		{/if}
		{#if costPoints.length === 0}
			<div class="chart-empty">
				<p class="chart-empty-title">{$_('insights.empty.title')}</p>
				<p class="chart-empty-desc">{$_('insights.empty.costs')}</p>
			</div>
		{:else if costMode === 'monthly'}
			<div class="chart-wrap">
				<BarChart
					bars={costPoints}
					formatValue={costFormatter}
					{locale}
					onbarclick={drillDownCost}
					clickHint={selectedVehicleId !== 'all' ? $_('insights.costs.viewDetails') : undefined}
				/>
			</div>
		{:else}
			<div class="chart-wrap">
				<LineChart points={costPoints} formatValue={costFormatter} {locale} />
			</div>
		{/if}
		{#if costByCategory.length > 1}
			<div class="category-breakdown">
				<h3 class="category-title">{$_('insights.costs.byCategory')}</h3>
				<ul class="category-list">
					{#each costByCategory as row (row.category)}
						<li class="category-row">
							<span class="category-name">{$_('finance.categories.' + row.category)}</span>
							<span
								class="category-track"
								role="presentation"
								onpointermove={(e) => {
									const el = e.currentTarget;
									el.style.setProperty(
										'--tip-x',
										`${e.clientX - el.getBoundingClientRect().left}px`
									);
								}}
								data-tooltip={$_('insights.costs.entries', { values: { count: row.count } })}
							>
								<span class="category-bar">
									<span class="category-bar-fill" style="width: {row.share * 100}%"></span>
								</span>
							</span>
							<span class="category-amount mono">
								{formatCurrency(row.cents, costCurrency, locale)}
							</span>
							<span class="category-share mono">
								{formatNumber(Math.round(row.share * 100), locale)}%
							</span>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</div>

{#if selectedVehicle}
	<MaintenanceReportModal
		bind:open={showReportModal}
		vehicleId={selectedVehicle.id}
		options={data.reportOptions[selectedVehicle.id]}
		from={timeRange === 'all' ? '' : rangeStart}
		to={new Date().toISOString().slice(0, 10)}
	/>
{/if}

<style>
	.insights-page {
		max-width: 860px;
		margin: 0 auto;
		padding: var(--space-6);
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
	}

	.page-header {
		margin-bottom: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		flex-wrap: wrap;
	}

	.report-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 2.75rem;
		height: 2.75rem;
		border: 1px solid var(--border);
		border-radius: var(--control-radius);
		background: var(--bg);
		color: var(--text-muted);
		cursor: pointer;
		transition:
			border-color 0.15s,
			color 0.15s;
	}

	.report-btn:hover {
		border-color: var(--border-strong);
		color: var(--text);
	}

	.report-btn:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.page-header-vehicle {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	:global(.page-header-avatar) {
		background: var(--bg-muted);
	}

	.page-title-row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	.vehicle-page-link {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 24px;
		height: 24px;
		border-radius: 6px;
		color: var(--text-subtle);
		flex-shrink: 0;
		transition:
			color 0.15s,
			background 0.15s;
	}

	.vehicle-page-link:hover {
		color: var(--text);
		background: var(--bg-muted);
	}

	.page-title {
		font-size: var(--text-2xl);
		font-weight: 600;
		color: var(--text);
		margin: 0;
	}

	.page-sub {
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin: var(--space-1) 0 0;
	}

	.insights-controls {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		flex-wrap: nowrap;
	}

	.insights-controls :global(.view-toggle) {
		flex-shrink: 0;
	}

	.pill-group {
		display: flex;
		flex: 1 1 auto;
		gap: var(--space-1);
		flex-wrap: nowrap;
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
		padding-bottom: 2px;
		min-width: 0;
		cursor: grab;
		user-select: none;
		background:
			linear-gradient(to right, var(--bg) 40%, transparent) 0 0 / 24px 100% local no-repeat,
			linear-gradient(to left, var(--bg) 40%, transparent) 100% 0 / 24px 100% local no-repeat,
			linear-gradient(to right, rgba(0, 0, 0, 0.1), transparent) 0 0 / 16px 100% scroll no-repeat,
			linear-gradient(to left, rgba(0, 0, 0, 0.1), transparent) 100% 0 / 16px 100% scroll no-repeat;
	}

	.pill-group::-webkit-scrollbar {
		display: none;
	}

	.pill {
		display: inline-flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.375rem 0.75rem;
		min-height: 2.75rem;
		border: 1px solid var(--border);
		border-radius: 100px;
		background: transparent;
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--text-muted);
		cursor: pointer;
		white-space: nowrap;
		flex-shrink: 0;
		user-select: none;
		transition:
			border-color 0.15s,
			color 0.15s,
			background 0.15s;
	}

	.pill:hover:not(.pill--active) {
		border-color: var(--border-strong);
		color: var(--text);
	}

	.pill:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.pill:active:not(.pill--active) {
		background: var(--bg-muted);
	}

	.pill--active {
		background: var(--text);
		color: var(--bg);
		border-color: var(--text);
	}

	.chart-card {
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 1.25rem 1.5rem;
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.chart-card-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		flex-wrap: wrap;
	}

	.chart-card-title-group {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
	}

	.chart-title {
		font-size: var(--text-lg);
		font-weight: 600;
		color: var(--text);
		margin: 0;
	}

	.chart-stat {
		font-size: var(--text-xl);
		font-weight: 600;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.mono {
		font-family: 'JetBrains Mono', ui-monospace, monospace;
	}

	.chart-card-controls {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.events-toggle {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		cursor: pointer;
	}
	@media (pointer: coarse) {
		.events-toggle {
			min-height: 44px;
		}
	}

	.events-checkbox {
		accent-color: var(--accent);
		width: 16px;
		height: 16px;
	}

	.events-label {
		font-size: var(--text-sm);
		color: var(--text-muted);
		font-weight: 500;
		user-select: none;
	}

	.chart-note {
		font-size: var(--text-xs);
		color: var(--text-subtle);
		margin: 0;
	}

	.chart-summary {
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin: 0;
	}

	.chart-wrap {
		width: 100%;
		overflow: hidden;
	}

	.category-breakdown {
		border-top: 1px solid var(--border);
		padding-top: var(--space-4);
	}

	.category-title {
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--text-muted);
		margin: 0 0 var(--space-3);
	}

	.category-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.category-row {
		display: grid;
		grid-template-columns: minmax(7rem, 10rem) 1fr 7.5rem 3.5rem;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-sm);
	}

	.category-name {
		color: var(--text);
	}

	.category-track {
		display: block;
		padding-block: 0.5rem;
		cursor: default;
	}

	.category-track::after {
		left: var(--tip-x, 50%);
		top: calc(100% + 2px);
	}

	.category-bar {
		display: block;
		height: 6px;
		border-radius: 3px;
		background: var(--bg-muted);
		overflow: hidden;
	}

	.category-bar-fill {
		display: block;
		height: 100%;
		background: var(--accent);
	}

	.category-amount,
	.category-share {
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: var(--text);
	}

	.category-share {
		color: var(--text-subtle);
	}

	@media (max-width: 640px) {
		.category-row {
			grid-template-columns: 1fr 7.5rem 3rem;
		}

		.category-track {
			display: none;
		}
	}

	.chart-empty {
		padding: var(--space-8) 0;
		text-align: center;
	}

	.chart-empty-title {
		font-size: var(--text-base);
		font-weight: 500;
		color: var(--text-muted);
		margin: 0 0 var(--space-1);
	}

	.chart-empty-desc {
		font-size: var(--text-sm);
		color: var(--text-subtle);
		margin: 0;
	}

	@media (max-width: 640px) {
		.insights-page {
			padding: var(--space-4) var(--space-3);
			gap: var(--space-4);
		}

		.chart-card {
			padding: var(--space-4);
		}

		.chart-card-header {
			flex-direction: column;
			align-items: flex-start;
		}

		.chart-card-header :global(.view-toggle) {
			width: 100%;
		}

		.chart-card-controls {
			flex-direction: column;
			align-items: stretch;
			width: 100%;
		}

		.insights-controls {
			flex-wrap: wrap;
		}

		.insights-controls :global(.view-toggle) {
			width: 100%;
		}

		.pill-group {
			flex-basis: 100%;
		}
	}
</style>
