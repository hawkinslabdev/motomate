<script lang="ts">
	import { DOC_TYPES } from '#lib/db/schema.js';
	import { reveal } from '#lib/utils/reveal.js';
	import { SvelteSet } from 'svelte/reactivity';
	import { _ } from '#lib/i18n/index.js';

	interface DocRecord {
		id: string;
		name: string;
		doc_type: string;
	}

	let {
		allDocs = [],
		file = $bindable(null),
		onchange
	}: {
		allDocs?: DocRecord[];
		file?: File | null;
		onchange?: () => void;
	} = $props();

	let attachType = $state('service');
	let showLinkNew = $state(false);
	const newLinkedDocIds = new SvelteSet<string>();

	const docTypeEntries = DOC_TYPES.filter((t) => t !== 'route').map((t) => [
		t,
		'documents.types.' + t
	]);

	const docMap = $derived(new Map(allDocs.map((d) => [d.id, d])));

	function handleAttachPick(e: Event) {
		file = (e.target as HTMLInputElement).files?.[0] ?? null;
		onchange?.();
	}
	function clearAttach() {
		file = null;
		onchange?.();
	}
	function toggleLink(id: string) {
		if (newLinkedDocIds.has(id)) newLinkedDocIds.delete(id);
		else newLinkedDocIds.add(id);
	}
</script>

<div class="form-attachments">
	<span class="field-label">
		{$_('vehicle.forms.fields.attachments', {
			values: { optional: $_('common.optional') }
		})}
	</span>
	<div class="attach-actions">
		{#if file}
			<span class="doc-chip">
				<span class="doc-chip-name">{file.name}</span>
				<button
					type="button"
					class="doc-chip-remove"
					onclick={clearAttach}
					aria-label={$_('common.remove')}
				>
					×
				</button>
			</span>
			<select name="attachment_type" class="input attach-type" bind:value={attachType}>
				{#each docTypeEntries as [val, key] (val)}
					<option value={val}>{$_(key)}</option>
				{/each}
			</select>
		{:else}
			<label class="attach-action-btn">
				<svg
					width="13"
					height="13"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path
						d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
					/>
				</svg>
				{$_('vehicle.forms.attachFile')}
				<input
					type="file"
					class="attach-file-input"
					accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
					onchange={handleAttachPick}
				/>
			</label>
		{/if}
		<button type="button" class="attach-action-btn" onclick={() => (showLinkNew = !showLinkNew)}>
			<svg
				width="13"
				height="13"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path
					d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
				/>
			</svg>
			{$_('vehicle.forms.linkDocument')}
		</button>
	</div>
	{#if showLinkNew}
		<div class="link-picker" {@attach reveal}>
			<div class="link-picker-header">
				<span class="link-picker-title">{$_('vehicle.forms.attachments.pickerTitle')}</span>
				<button type="button" class="link-picker-close" onclick={() => (showLinkNew = false)}>
					×
				</button>
			</div>
			{#if allDocs.length === 0}
				<p class="link-picker-empty">{$_('vehicle.forms.attachments.noDocuments')}</p>
			{:else}
				<ul class="link-picker-list">
					{#each allDocs as doc (doc.id)}
						<li>
							<label class="link-picker-item link-picker-item--check">
								<input
									type="checkbox"
									checked={newLinkedDocIds.has(doc.id)}
									onchange={() => toggleLink(doc.id)}
								/>
								<span class="doc-chip-type">{$_('documents.types.' + doc.doc_type)}</span>
								<span class="link-picker-item-name">{doc.name}</span>
							</label>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
	{#if newLinkedDocIds.size > 0}
		<div class="attach-chips">
			{#each [...newLinkedDocIds] as id (id)}
				{const doc = $derived(docMap.get(id))}
				{#if doc}
					<span class="doc-chip">
						<span class="doc-chip-type">{$_('documents.types.' + doc.doc_type)}</span>
						<span class="doc-chip-name">
							{doc.name.length > 24 ? doc.name.slice(0, 24) + '…' : doc.name}
						</span>
						<button
							type="button"
							class="doc-chip-remove"
							onclick={() => toggleLink(id)}
							aria-label={$_('common.remove')}
						>
							×
						</button>
					</span>
				{/if}
			{/each}
		</div>
	{/if}

	{#each [...newLinkedDocIds] as id (id)}
		<input type="hidden" name="linked_doc_id" value={id} />
	{/each}
</div>

<style>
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

	.form-attachments {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.attach-actions {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.attach-action-btn {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		padding: 0.375rem 0.625rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: none;
		cursor: pointer;
		font-size: var(--text-sm);
		color: var(--text-muted);
		width: 100%;
	}

	.attach-action-btn:hover {
		background: var(--bg-muted);
		color: var(--text);
	}

	.attach-file-input {
		display: none;
	}

	.attach-type {
		min-height: var(--control-h-sm);
		padding: 0.375rem 0.5rem;
	}

	.attach-chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.doc-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		background: var(--bg-muted);
		border: 1px solid var(--border);
		border-radius: 6px;
		padding: 0.25rem 0.5rem;
		font-size: var(--text-xs);
	}

	.doc-chip-name {
		font-size: var(--text-xs);
		color: var(--text);
		max-width: 140px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.doc-chip-type {
		font-size: var(--text-xs);
		color: var(--text-muted);
	}

	.doc-chip-remove {
		background: none;
		border: none;
		cursor: pointer;
		color: var(--text-subtle);
		padding: 0;
		line-height: 1;
		font-size: 1rem;
	}

	.doc-chip-remove:hover {
		color: var(--status-overdue);
	}

	.link-picker {
		border: 1px solid var(--border);
		border-radius: 10px;
		overflow: hidden;
	}

	.link-picker-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.625rem var(--space-3);
		border-bottom: 1px solid var(--border);
		background: var(--bg-subtle);
	}

	.link-picker-title {
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--text);
	}

	.link-picker-close {
		background: none;
		border: none;
		cursor: pointer;
		color: var(--text-subtle);
		font-size: 1.125rem;
		line-height: 1;
		padding: 0;
	}

	.link-picker-empty {
		padding: var(--space-3);
		font-size: var(--text-sm);
		color: var(--text-muted);
		margin: 0;
	}

	.link-picker-list {
		list-style: none;
		margin: 0;
		padding: var(--space-1);
		max-height: 180px;
		overflow-y: auto;
	}

	.link-picker-item {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: 0.375rem var(--space-2);
		border-radius: 6px;
		cursor: pointer;
		font-size: var(--text-sm);
	}

	.link-picker-item:hover {
		background: var(--bg-muted);
	}

	.link-picker-item--check input {
		accent-color: var(--accent);
	}

	.link-picker-item-name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
