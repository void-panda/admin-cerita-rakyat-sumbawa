<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn } from '$lib/utils';

	type Props = {
		class?: string;
		children?: import('svelte').Snippet;
	} & HTMLAttributes<HTMLTableSectionElement>;

	let { class: className = '', children, ...restProps }: Props = $props();
</script>

<tfoot class={cn('border-t bg-muted/50 font-medium [&>tr]:last:border-b-0', className)} {...restProps}>
	{@render children?.()}
</tfoot>
