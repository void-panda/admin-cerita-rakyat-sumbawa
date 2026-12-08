<script lang="ts">
	import { setContext } from 'svelte';

	type Props = {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		children?: import('svelte').Snippet;
	};

	let { open = $bindable(false), onOpenChange, children }: Props = $props();

	function close() {
		open = false;
		onOpenChange?.(false);
	}

	setContext('dialog', {
		get open() {
			return open;
		},
		close
	});
</script>

{#if open}
	{@render children?.()}
{/if}
