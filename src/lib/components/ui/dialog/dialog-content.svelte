<script lang="ts">
	import { getContext } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { X } from 'lucide-svelte';
	import { cn } from '$lib/utils';

	type Props = {
		class?: string;
		children?: import('svelte').Snippet;
	} & HTMLAttributes<HTMLDivElement>;

	let { class: className = '', children, ...restProps }: Props = $props();

	const dialog = getContext<{ open: boolean; close: () => void }>('dialog');

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			dialog?.close();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<div
	class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
	role="presentation"
	onclick={(e) => {
		if (e.target === e.currentTarget) dialog?.close();
	}}
>
	<div
		role="dialog"
		aria-modal="true"
		class={cn(
			'relative z-50 grid w-full max-w-lg gap-4 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg',
			className
		)}
		{...restProps}
	>
		<button
			type="button"
			onclick={() => dialog?.close()}
			class="absolute right-4 top-4 rounded-md p-1 text-muted-foreground opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
			aria-label="Tutup dialog"
		>
			<X class="h-4 w-4" />
		</button>
		{@render children?.()}
	</div>
</div>
