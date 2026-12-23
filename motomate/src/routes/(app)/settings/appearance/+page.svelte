<script lang="ts">
	import { untrack } from 'svelte';
	import { _ } from 'svelte-i18n';
	import { resolveTheme, persistTheme } from '#lib/utils/theme.js';
	import {
		APPEARANCE_OPTIONS,
		applyAppearance,
		type Appearance,
		type AppearanceKey
	} from '#lib/utils/appearance.js';

	let { data } = $props();

	type Theme = 'light' | 'dark' | 'system';
	const themeOptions: Theme[] = ['light', 'dark', 'system'];
	const displayRows: AppearanceKey[] = ['text', 'density', 'motion'];

	let selectedTheme = $state<Theme>(untrack(() => data.theme));

	let appearance = $state<Appearance>(untrack(() => data.appearance));

	async function save(field: string, value: string) {
		const fd = new FormData();
		fd.set(field, value);
		await fetch('/settings/profile?/savePrefs', { method: 'POST', body: fd });
	}

	function setTheme(t: Theme) {
		selectedTheme = t;
		persistTheme(t);
		document.documentElement.dataset.theme = resolveTheme(t);
		save('theme', t);
	}

	function selected(key: AppearanceKey): string {
		return appearance[key] ?? APPEARANCE_OPTIONS[key][0];
	}

	function setOption(key: AppearanceKey, value: string) {
		appearance = { ...appearance, [key]: value };
		applyAppearance(appearance);
		save('appearance', JSON.stringify(appearance));
	}
</script>

<svelte:head><title>{$_('settings.appearance.title')} · Settings</title></svelte:head>

<div class="intro">
	<h2 class="section-title">{$_('settings.appearance.title')}</h2>
	<p class="section-desc">{$_('settings.appearance.subtitle')}</p>
</div>

{#snippet optionRow(key: AppearanceKey)}
	<div class={['row', { 'row--desktop-only': key === 'density' }]}>
		<span class="row-label" id="{key}-label">{$_(`settings.appearance.${key}.title`)}</span>
		<div class="seg" role="group" aria-labelledby="{key}-label">
			{#each APPEARANCE_OPTIONS[key] as opt}
				<button
					type="button"
					class={['seg-opt', { 'seg-opt--active': selected(key) === opt }]}
					aria-pressed={selected(key) === opt}
					onclick={() => setOption(key, opt)}
				>
					{#if key === 'accent'}
						<span class="swatch" style="background: var(--preset-{opt})" aria-hidden="true"></span>
					{/if}
					{$_(`settings.appearance.${key}.${opt}`)}
				</button>
			{/each}
		</div>
	</div>
{/snippet}

<section class="group" aria-labelledby="colour-title">
	<h3 class="group-title" id="colour-title">{$_('settings.appearance.groupColour')}</h3>
	<div class="row">
		<span class="row-label" id="theme-label">{$_('layout.theme.title')}</span>
		<div class="seg" role="group" aria-labelledby="theme-label">
			{#each themeOptions as opt}
				<button
					type="button"
					class={['seg-opt', { 'seg-opt--active': selectedTheme === opt }]}
					aria-pressed={selectedTheme === opt}
					onclick={() => setTheme(opt)}
				>
					{$_(`layout.theme.${opt}`)}
				</button>
			{/each}
		</div>
	</div>
	{#if selectedTheme !== 'light'}
		{@render optionRow('dark')}
	{/if}
	{@render optionRow('accent')}
</section>

<section class="group" aria-labelledby="display-title">
	<h3 class="group-title" id="display-title">{$_('settings.appearance.groupDisplay')}</h3>
	{#each displayRows as key}
		{@render optionRow(key)}
	{/each}
</section>

<style>
	.section-desc {
		font-size: var(--text-sm);
		color: var(--text-muted);
		line-height: var(--leading-base);
		margin: 0;
	}
	.intro {
		margin-bottom: var(--space-6);
	}
	.group {
		margin-bottom: var(--space-7);
	}
	.group-title {
		font-size: var(--text-lg);
		font-weight: 600;
		line-height: var(--leading-tight);
		color: var(--text);
		margin: 0 0 var(--space-2);
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--border);
	}
	.row:last-child {
		border-bottom: none;
	}
	.row-label {
		font-size: var(--text-base);
		font-weight: 500;
		color: var(--text);
	}
	.seg {
		display: inline-flex;
		flex-shrink: 0;
		gap: 2px;
		padding: 3px;
		border-radius: 10px;
		background: var(--bg-muted);
	}
	.seg-opt {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		padding: 0.375rem 0.875rem;
		border: none;
		border-radius: 7px;
		background: transparent;
		color: var(--text-muted);
		font-size: var(--text-sm);
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background 0.15s,
			color 0.15s;
	}
	.seg-opt:hover {
		color: var(--text);
	}
	.seg-opt--active {
		background: var(--bg);
		color: var(--text);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
	}
	:global([data-theme='dark']) .seg-opt--active {
		background: var(--border-strong);
		box-shadow: none;
	}
	.swatch {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		flex-shrink: 0;
	}

	@media (max-width: 640px) {
		.row {
			flex-direction: column;
			align-items: stretch;
			gap: var(--space-2);
		}
		.seg {
			display: flex;
		}
		.seg-opt {
			flex: 1;
			justify-content: center;
			padding: 0.5rem 0.5rem;
		}
	}
	@media (max-width: 768px) {
		.row--desktop-only {
			display: none;
		}
	}
</style>
