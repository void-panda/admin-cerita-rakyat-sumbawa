<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	type Props = {
		value?: string | null;
		class?: string;
	} & Omit<HTMLTextareaAttributes, 'value'>;

	let { value = $bindable(''), class: className = '', ...restProps }: Props = $props();
</script>

<textarea
	bind:value
	class={cn(
		'flex min-h-[80px] w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
	{...restProps}
></textarea>
