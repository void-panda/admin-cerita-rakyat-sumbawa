<script lang="ts">
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	type Props = {
		value?: string | number | null;
		class?: string;
		children?: import('svelte').Snippet;
	} & Omit<HTMLSelectAttributes, 'value'>;

	let { value = $bindable(''), class: className = '', children, ...restProps }: Props = $props();
</script>

<select
	bind:value
	class={cn(
		'flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1 text-sm text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</select>
