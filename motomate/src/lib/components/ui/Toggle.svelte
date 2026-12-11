<script lang="ts">
	let {
		checked = $bindable(false),
		label,
		type = 'button',
		small = false
	}: { checked?: boolean; label: string; type?: 'button' | 'submit'; small?: boolean } = $props();
</script>

<button
	{type}
	role="switch"
	class="toggle-btn"
	class:toggle-btn--on={checked}
	class:toggle-btn--sm={small}
	aria-checked={checked}
	aria-label={label}
	onclick={() => {
		if (type === 'button') checked = !checked;
	}}
>
	<span class="toggle-thumb"></span>
</button>
