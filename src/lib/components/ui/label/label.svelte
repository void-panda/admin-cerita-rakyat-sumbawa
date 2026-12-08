<script lang="ts">
	import type { HTMLLabelAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	type Props = {
		class?: string;
		children?: import('svelte').Snippet;
	} & HTMLLabelAttributes;

	let { class: className = '', children, ...restProps }: Props = $props();
</script>

<label
	class={cn(
		'text-sm font-medium leading-none text-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</label>
