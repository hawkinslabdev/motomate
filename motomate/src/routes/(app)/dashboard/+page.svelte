<script lang="ts">
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import type { PageData } from './$types';
	import AttentionCard from '#lib/components/ui/AttentionCard.svelte';
	import PushBanner from '#lib/components/ui/PushBanner.svelte';
	import { pushSupport, type PushSupport } from '#lib/utils/pwa.js';
	import {
		formatCurrency,
		formatDateShort,
		formatMeasurement,
		formatMoneyTotal,
		formatNumber
	} from '#lib/utils/format.js';
	import { defaultVehicleEmoji } from '#lib/utils/vehicle-avatar.js';
	import { _ } from '#lib/i18n/index.js';
	import { sheet } from '#lib/stores/sheet.svelte.js';
	import ServiceLogForm from '#lib/components/vehicle/ServiceLogForm.svelte';

	let { data }: { data: PageData } = $props();

	let locallyDismissed = $state(false);
	let permissionDenied = $state(false);
	let push = $state<PushSupport>('unsupported');
	$effect(() => {
		permissionDenied = typeof Notification !== 'undefined' && Notification.permission === 'denied';
		push = pushSupport();
	});

	const showPushBanner = $derived(
		!!data.vapidPublicKey &&
			!data.pushChannelEnabled &&
			!data.pushBannerDismissed &&
			!permissionDenied &&
			!locallyDismissed &&
			push !== 'unsupported'
	);

	const currentLocale = $derived(data.formatLocale);
	const _currency = $derived(data.user.settings.currency ?? 'EUR');

	const hour = new Date().getHours();
	const displayName = $derived(data.user.settings.display_name ?? null);
	const greeting = $derived(
		displayName
			? hour < 12
				? $_('dashboard.greeting.morningNamed', { values: { name: displayName } })
				: hour < 18
					? $_('dashboard.greeting.afternoonNamed', { values: { name: displayName } })
					: $_('dashboard.greeting.eveningNamed', { values: { name: displayName } })
			: hour < 12
				? $_('dashboard.greeting.morning')
				: hour < 18
					? $_('dashboard.greeting.afternoon')
					: $_('dashboard.greeting.evening')
	);

	type TrackerItem = (typeof data.overdueTrackers)[number];
	const attentionItems = $derived([
		...data.overdueTrackers.map((t: TrackerItem) => ({ ...t, status: 'overdue' as const })),
		...data.dueTrackers.map((t: TrackerItem) => ({ ...t, status: 'due' as const }))
	]);
	const visibleAttention = $derived(attentionItems.slice(0, 3));
	const hiddenByVehicle = $derived.by(() => {
		const hidden = attentionItems.slice(3);
		const map = new Map<string, { vehicleId: string; vehicleName: string; count: number }>();
		for (const item of hidden) {
			const id = item.vehicle.id;
			if (!map.has(id)) map.set(id, { vehicleId: id, vehicleName: item.vehicle.name, count: 0 });
			map.get(id)!.count++;
		}
		return [...map.values()];
	});

	function logTracker(tracker: TrackerItem) {
		const v = tracker.vehicle;
		sheet.openSheet(ServiceLogForm, $_('vehicle.forms.logService'), {
			vehicleId: v.id,
			odometerUnit: v.odometer_unit,
			currentOdometer: v.current_odometer,
			today: new Date().toLocaleDateString('sv-SE'),
			trackers: attentionItems.filter((t) => t.vehicle.id === v.id),
			preselect: [tracker.id],
			action: `/vehicles/${v.id}?/logService`
		});
	}

	function attentionDetail(tracker: (typeof data.overdueTrackers)[0]) {
		const v = tracker.vehicle;
		if (tracker.status === 'overdue' && tracker.next_due_odometer && v.current_odometer) {
			const diff = v.current_odometer - tracker.next_due_odometer;
			if (diff > 0)
				return $_('vehicle.detail.overdueByKm', {
					values: { km: formatNumber(diff, currentLocale), unit: v.odometer_unit }
				});
		}
		if (tracker.status === 'overdue') return $_('vehicle.detail.overdue');
		if (tracker.next_due_odometer) {
			const diff = tracker.next_due_odometer - (tracker.vehicle as any).current_odometer;
			if (diff > 0)
				return $_('vehicle.detail.dueInKm', {
					values: { km: formatNumber(diff, currentLocale), unit: v.odometer_unit }
				});
		}
		if (tracker.next_due_at)
			return $_('vehicle.detail.dueDate', {
				values: { date: formatDateShort(tracker.next_due_at, currentLocale) }
			});
		return $_('vehicle.detail.dueSoon');
	}
</script>

<svelte:head><title>Dashboard &middot; MotoMate</title></svelte:head>

<div class="dashboard">
	{#if showPushBanner}
		<div class="push-banner-slot">
			<PushBanner
				vapidPublicKey={data.vapidPublicKey}
				onDone={() => (locallyDismissed = true)}
				installFirst={push === 'install-first'}
			/>
		</div>
	{/if}

	<div class="dash-greeting">
		<h1 class="greeting-text">{greeting}.</h1>
		<p
			class={[
				'status-summary',
				{
					'summary--overdue': data.overdueTrackers.length > 0,
					'summary--due': data.overdueTrackers.length === 0 && data.dueTrackers.length > 0
				}
			]}
		>
			{#if data.overdueTrackers.length > 0}
				{$_('dashboard.status.overdue', { values: { count: data.overdueTrackers.length } })}
			{:else if data.dueTrackers.length > 0}
				{$_('dashboard.status.dueSoon', { values: { count: data.dueTrackers.length } })}
			{:else if data.vehicles.length > 0}
				{$_('dashboard.status.allGood')}
			{:else}
				{$_('dashboard.status.addFirst')}
			{/if}
		</p>
	</div>

	{#if attentionItems.length > 0}
		<section class="dash-section">
			<h2 class="section-eyebrow">{$_('dashboard.sections.needsAttention')}</h2>
			<div class="attention-list">
				{#each visibleAttention as tracker (tracker.id)}
					<AttentionCard
						status={tracker.status}
						vehicleName={tracker.vehicle.name}
						taskName={tracker.template.name}
						detail={attentionDetail(tracker)}
						onlog={() => logTracker(tracker)}
					/>
				{/each}
			</div>
			{#if hiddenByVehicle.length > 0}
				<p class="attention-overflow">
					{#each hiddenByVehicle as group, i (group.vehicleId)}
						{#if i > 0}<span class="sep" aria-hidden="true">·</span>{/if}
						<a href="/vehicles/{group.vehicleId}/maintenance">
							{$_('dashboard.attention.moreOnVehicle', {
								values: { count: group.count, vehicleName: group.vehicleName }
							})}
						</a>
					{/each}
				</p>
			{/if}
		</section>
	{/if}

	{#if data.vehicles.length > 0}
		<section class="dash-section">
			<div class="section-header">
				<h2 class="section-eyebrow">{$_('dashboard.sections.garage')}</h2>
				<a href="/vehicles" class="section-link">{$_('dashboard.viewAll')}</a>
			</div>
			<div class="entry-list">
				{#each data.vehicles as vehicle (vehicle.id)}
					{const avatarEmoji = $derived(
						vehicle.meta?.avatar_emoji ?? defaultVehicleEmoji(vehicle.type)
					)}
					{const hasAvatarImage = $derived(!!vehicle.cover_image_key)}
					{const vStatus = $derived(data.vehicleStatus[vehicle.id] ?? 'ok')}
					<a href="/vehicles/{vehicle.id}" class="entry">
						<div class="entry-avatar" aria-hidden="true">
							{#if hasAvatarImage}
								<img src="/api/files?key={vehicle.cover_image_key}" alt="" class="avatar-img" />
							{:else}
								{avatarEmoji}
							{/if}
						</div>
						<div class="entry-body">
							<div class="entry-title">{vehicle.name}</div>
							<div class="entry-meta">
								<span>{vehicle.make} {vehicle.model} · {vehicle.year}</span>
								<span class="sep">·</span>
								<span class="mono">
									{formatMeasurement(
										vehicle.current_odometer,
										vehicle.odometer_unit,
										currentLocale
									)}
								</span>
							</div>
						</div>
						{#if vStatus !== 'ok'}
							<span
								class={[
									'vehicle-status-dot',
									{
										'vehicle-status-dot--overdue': vStatus === 'overdue',
										'vehicle-status-dot--due': vStatus === 'due'
									}
								]}
								aria-label={vStatus}
							></span>
						{/if}
					</a>
				{/each}
			</div>
		</section>
	{/if}

	{#if data.recentLogs.length > 0}
		<section class="dash-section">
			<h2 class="section-eyebrow">{$_('dashboard.sections.recentActivity')}</h2>
			<div class="entry-list">
				{#each data.recentLogs as log (log.id)}
					<a href="/vehicles/{log.vehicle_id}/maintenance" class="entry">
						<div class="entry-body">
							<div class="entry-title">
								{log.trackerName ?? log.notes?.split('\n')[0] ?? $_('dashboard.serviceEntry')}
							</div>
							<div class="entry-meta">
								<span>{log.vehicle.name}</span>
								<span class="sep">·</span>
								<span class="mono">
									{formatMeasurement(
										log.odometer_at_service,
										log.vehicle.odometer_unit,
										currentLocale
									)}
								</span>
								{#if log.cost_cents}
									<span class="sep">·</span>
									<span class="mono cost">
										{formatCurrency(log.cost_cents, log.currency, currentLocale)}
									</span>
								{/if}
								<span class="sep">·</span>
								<span class="date">{formatDateShort(log.performed_at, currentLocale)}</span>
							</div>
						</div>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	{#if data.vehicles.length > 0}
		<section class="dash-section">
			<div class="section-header">
				<h2 class="section-eyebrow">{$_('dashboard.sections.thisYear')}</h2>
			</div>
			<div class="year-list">
				{#each data.vehicles as vehicle (vehicle.id)}
					{const yearCost = $derived(data.yearCostByVehicle[vehicle.id])}
					{#if yearCost}
						<a href="/insights?v={vehicle.id}" class="year-entry">
							<span class="year-vehicle">
								{vehicle.meta?.avatar_emoji ?? defaultVehicleEmoji(vehicle.type)}
								{vehicle.name}
							</span>
							<span class="year-cost mono">
								{formatMoneyTotal(yearCost.total, currentLocale)}
							</span>
							<svg
								class="year-arrow"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<polyline points="9 18 15 12 9 6" />
							</svg>
						</a>
					{/if}
				{/each}
			</div>
		</section>
	{/if}

	{#if data.vehicles.length === 0}
		<section class="dash-section">
			<EmptyState
				title={$_('dashboard.empty.title')}
				description={data.user.onboarding_done
					? $_('dashboard.empty.descriptionActive')
					: $_('dashboard.empty.descriptionOnboarding')}
			>
				<a href="/vehicles/new" class="btn-primary">{$_('dashboard.empty.submit')}</a>
			</EmptyState>
		</section>
	{/if}
</div>

<style>
	.dashboard {
		padding: var(--space-8) var(--space-6);
		max-width: 860px;
		margin: 0 auto;
	}

	.push-banner-slot {
		margin-bottom: var(--space-6);
	}

	/* Greeting */
	.dash-greeting {
		margin-bottom: var(--space-10);
	}
	.greeting-text {
		font-size: clamp(1.375rem, 5vw + 0.5rem, 1.75rem);
		font-weight: 600;
		color: var(--text);
		letter-spacing: -0.02em;
		line-height: var(--leading-tight);
		margin: 0 0 var(--space-2);
		overflow-wrap: break-word;
	}
	.status-summary {
		font-size: var(--text-base);
		color: var(--text-muted);
		margin: 0;
		line-height: var(--leading-snug);
	}
	.status-summary.summary--overdue {
		color: var(--status-overdue);
	}
	.status-summary.summary--due {
		color: var(--status-due);
	}

	/* Sections */
	.dash-section {
		margin-bottom: var(--space-8);
	}
	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--space-3);
	}
	.section-header .section-eyebrow {
		margin: 0;
	}
	.section-link {
		font-size: var(--text-sm);
		color: var(--accent);
		text-decoration: none;
		font-weight: 500;
	}

	/* Attention cards */
	.attention-list {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.attention-overflow {
		margin: var(--space-3) 0 0;
		font-size: var(--text-sm);
		color: var(--text-subtle);
	}
	.attention-overflow .sep {
		margin: 0 0.375rem;
	}
	.attention-overflow a {
		color: var(--text-muted);
		text-decoration: none;
	}
	.attention-overflow a:hover {
		color: var(--accent);
	}

	/* Open entry list */
	.entry-list {
		display: flex;
		flex-direction: column;
	}

	.entry {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) 0;
		text-decoration: none;
		border-bottom: 1px solid var(--border);
		min-width: 0;
		transition: opacity 0.1s;
	}
	.entry:first-child {
		border-top: 1px solid var(--border);
	}
	.entry:hover {
		opacity: 0.75;
	}

	.entry:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -1px;
		border-radius: 4px;
	}

	.entry-avatar {
		font-size: 1.25rem;
		flex-shrink: 0;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--bg-muted);
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
	}
	.avatar-img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.entry-body {
		flex: 1;
		min-width: 0;
	}
	.entry-title {
		font-size: var(--text-base);
		font-weight: 500;
		color: var(--text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		line-height: var(--leading-snug);
	}
	.entry-meta {
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin-top: 0.125rem;
		display: flex;
		flex-wrap: nowrap;
		gap: 0.25rem;
		align-items: center;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sep {
		color: var(--text-subtle);
		flex-shrink: 0;
	}
	.mono {
		font-family: var(--font-sans);
		font-variant-numeric: tabular-nums;
	}
	.date {
		flex-shrink: 0;
		color: var(--text-subtle);
	}

	.vehicle-status-dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		flex-shrink: 0;
		background: var(--border-strong);
	}
	.vehicle-status-dot--due {
		background: var(--status-due);
	}
	.vehicle-status-dot--overdue {
		background: var(--status-overdue);
	}

	/* This year */
	.year-list {
		display: flex;
		flex-direction: column;
	}
	.year-entry {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--border);
		text-decoration: none;
		transition: opacity 0.1s;
	}
	.year-entry:first-child {
		border-top: 1px solid var(--border);
	}
	.year-entry:hover {
		opacity: 0.75;
	}

	.year-entry:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -1px;
		border-radius: 4px;
	}
	.year-vehicle {
		flex: 1;
		font-size: var(--text-sm);
		color: var(--text-muted);
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.year-cost {
		font-size: var(--text-sm);
		color: var(--text);
		font-weight: 500;
		flex-shrink: 0;
	}
	.year-arrow {
		width: 14px;
		height: 14px;
		color: var(--text-subtle);
		flex-shrink: 0;
	}

	/* Empty state */
	.btn-primary {
		display: inline-flex;
		align-items: center;
		padding: 0.5rem 1.25rem;
		background: var(--accent);
		color: var(--accent-fg);
		border-radius: var(--control-radius);
		font-size: var(--text-sm);
		font-weight: 500;
		text-decoration: none;
	}
	.btn-primary:hover {
		background: var(--accent-hover);
	}

	@media (max-width: 640px) {
		.dashboard {
			padding: var(--space-5) var(--space-4);
		}
		.dash-greeting {
			margin-bottom: var(--space-7);
		}
		.entry-meta {
			flex-wrap: wrap;
			overflow: visible;
			white-space: normal;
		}
	}
</style>
