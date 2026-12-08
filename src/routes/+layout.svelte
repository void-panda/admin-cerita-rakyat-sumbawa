<script lang="ts">
	import '../app.css';
	import { navigating } from '$app/stores';
	import { Toaster } from 'svelte-sonner';

	let { children } = $props();
</script>

{#if $navigating}
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden bg-primary/20"
		role="progressbar"
		aria-label="Memuat halaman"
	>
		<div class="animate-loading-bar h-full w-1/2 bg-primary"></div>
	</div>
{/if}

<Toaster position="top-right" richColors closeButton />

{@render children()}
