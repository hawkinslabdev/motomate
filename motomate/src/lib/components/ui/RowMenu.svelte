<script lang="ts">
	import { _ } from '#lib/i18n/index.js';

	interface Item {
		label: string;
		href?: string;
		onclick?: () => void;
		danger?: boolean;
	}

	let { items }: { items: Item[] } = $props();

	const menuId = $props.id();
	let open = $state(false);
	let root: HTMLDivElement;
	let trigger: HTMLButtonElement;
	let dropdown = $state<HTMLDivElement>();
	let initialFocus: number | undefined;

	function closeMenu(restoreFocus = false) {
		open = false;
		if (restoreFocus) trigger.focus({ preventScroll: true });
	}

	function menuItems() {
		return Array.from(dropdown?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
	}

	function handleMenuKey(event: KeyboardEvent) {
		const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
		if (!keys.includes(event.key)) return;
		const options = menuItems();
		const current = options.indexOf(document.activeElement as HTMLElement);
		let next = 0;
		if (event.key === 'End') next = options.length - 1;
		if (event.key === 'ArrowDown') next = (current + 1) % options.length;
		if (event.key === 'ArrowUp') next = current <= 0 ? options.length - 1 : current - 1;
		event.preventDefault();
		options[next]?.focus({ preventScroll: true });
	}

	$effect(() => {
		if (!open || !dropdown) return;
		const panel = dropdown;
		const viewport = window.visualViewport;
		const header = document.querySelector<HTMLElement>('.topnav');
		const bottomTabs = document.querySelector<HTMLElement>('.bottom-tabs');

		function positionMenu() {
			const edge = 8;
			const gap = 4;
			const viewportLeft = viewport?.offsetLeft ?? 0;
			const viewportTop = viewport?.offsetTop ?? 0;
			const left = viewportLeft + edge;
			const right = viewportLeft + (viewport?.width ?? document.documentElement.clientWidth) - edge;
			const top = Math.max(viewportTop, header?.getBoundingClientRect().bottom ?? 0) + edge;
			const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
			const bottom =
				Math.min(
					viewportBottom,
					bottomTabs?.offsetHeight ? bottomTabs.getBoundingClientRect().top : viewportBottom
				) - edge;
			const anchor = trigger.getBoundingClientRect();
			if (anchor.bottom <= top - edge || anchor.top >= bottom + edge) {
				closeMenu();
				return;
			}

			panel.style.setProperty('--menu-max-width', `${right - left}px`);
			panel.style.maxHeight = '';
			const { height, width } = panel.getBoundingClientRect();
			const aboveEnd = Math.min(anchor.top - gap, bottom);
			const belowStart = Math.max(anchor.bottom + gap, top);
			const above = Math.max(0, aboveEnd - top);
			const below = Math.max(0, bottom - belowStart);
			const opensAbove = height > below && above > below;
			const availableHeight = opensAbove ? above : below;
			const menuTop = opensAbove ? aboveEnd - Math.min(height, availableHeight) : belowStart;
			panel.style.maxHeight = `${availableHeight}px`;
			panel.style.left = `${Math.max(left, Math.min(anchor.right - width, right - width))}px`;
			panel.style.top = `${menuTop}px`;
			panel.style.visibility = 'visible';
		}

		positionMenu();
		if (initialFocus !== undefined) menuItems().at(initialFocus)?.focus({ preventScroll: true });

		const listeners = new AbortController();
		const options = { signal: listeners.signal, passive: true };
		window.addEventListener('scroll', positionMenu, options);
		window.addEventListener('resize', positionMenu, options);
		viewport?.addEventListener('scroll', positionMenu, options);
		viewport?.addEventListener('resize', positionMenu, options);
		return () => listeners.abort();
	});
</script>

<svelte:window
	onclick={(event) => {
		if (open && !event.composedPath().includes(root)) closeMenu();
	}}
	onkeydown={(e) => {
		if (open && e.key === 'Escape') closeMenu(root.contains(document.activeElement));
	}}
/>

<div class="row-menu" bind:this={root}>
	<button
		bind:this={trigger}
		type="button"
		class="row-menu-btn"
		class:active={open}
		onclick={(event) => {
			initialFocus = event.detail === 0 ? 0 : undefined;
			open = !open;
		}}
		onkeydown={(event) => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
			event.preventDefault();
			initialFocus = event.key === 'ArrowDown' ? 0 : -1;
			if (open) menuItems().at(initialFocus)?.focus({ preventScroll: true });
			else open = true;
		}}
		aria-label={$_('common.entryOptions')}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={open ? menuId : undefined}
	>
		⋮
	</button>
	{#if open}
		<div
			bind:this={dropdown}
			id={menuId}
			class="row-menu-dropdown"
			role="menu"
			tabindex="-1"
			aria-label={$_('common.entryOptions')}
			onkeydown={handleMenuKey}
			onfocusout={(event) => {
				if (event.relatedTarget && !root.contains(event.relatedTarget as Node)) closeMenu();
			}}
		>
			{#each items as item}
				{#if item.href}
					<a
						role="menuitem"
						class="row-menu-item"
						href={item.href}
						target="_blank"
						rel="noopener"
						onclick={() => closeMenu(root.contains(document.activeElement))}
					>
						{item.label}
					</a>
				{:else}
					<button
						type="button"
						role="menuitem"
						class="row-menu-item"
						class:row-menu-item--danger={item.danger}
						onclick={() => {
							closeMenu(root.contains(document.activeElement));
							item.onclick?.();
						}}
					>
						{item.label}
					</button>
				{/if}
			{/each}
		</div>
	{/if}
</div>

<style>
	.row-menu {
		flex-shrink: 0;
		align-self: center;
	}
	.row-menu-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--control-icon);
		height: var(--control-icon);
		background: none;
		border: 1px solid transparent;
		border-radius: var(--control-radius);
		color: var(--text-subtle);
		font-size: 1rem;
		line-height: 1;
		cursor: pointer;
	}
	.row-menu-btn:hover,
	.row-menu-btn.active {
		background: var(--bg-muted);
		border-color: var(--border);
		color: var(--text);
	}
	.row-menu-btn:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.row-menu-dropdown {
		position: fixed;
		z-index: 55;
		width: max-content;
		min-width: min(140px, var(--menu-max-width, 100%));
		max-width: var(--menu-max-width, 100%);
		visibility: hidden;
		overflow-y: auto;
		padding: 0.25rem;
		display: flex;
		flex-direction: column;
		gap: 1px;
		background: var(--bg);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		box-shadow: var(--shadow-pop);
	}
	.row-menu-item {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		width: 100%;
		padding: 0.5rem 0.75rem;
		border: none;
		border-radius: 5px;
		background: none;
		color: var(--text);
		font-size: var(--text-sm);
		font-weight: 500;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
	}
	.row-menu-item:hover {
		background: var(--bg-muted);
	}
	.row-menu-item:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.row-menu-item--danger {
		color: var(--status-overdue);
	}
	@media (pointer: coarse) {
		.row-menu-btn {
			width: 44px;
			height: 44px;
		}
		.row-menu-item {
			min-height: 44px;
		}
	}
</style>
