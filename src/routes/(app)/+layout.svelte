<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/stores';
	import {
		BarChart3,
		BookOpen,
		Loader2,
		LogOut,
		Menu,
		MessageSquare,
		Tags,
		Users,
		X
	} from 'lucide-svelte';
	import { cn } from '$lib/utils';

	let { data, children } = $props();
	let mobileMenuOpen = $state(false);
	let loggingOut = $state(false);

	const navItems = [
		{
			label: 'Analitik',
			href: '/dashboard',
			icon: BarChart3
		},
		{
			label: 'Cerita',
			href: '/cerita',
			icon: BookOpen
		},
		{
			label: 'Kategori',
			href: '/kategori',
			icon: Tags
		},
		{
			label: 'Pengguna',
			href: '/pengguna',
			icon: Users
		},
		{
			label: 'Ulasan',
			href: '/ulasan',
			icon: MessageSquare
		}
	];

	function isActive(href: string, pathname: string): boolean {
		return pathname === href || pathname.startsWith(`${href}/`);
	}

	const currentTitle = $derived.by(() => {
		const found = navItems.find((item) => isActive(item.href, $page.url.pathname));
		return found?.label ?? 'Admin';
	});

	const adminName = $derived(data.profile?.nama || data.user?.email || 'Admin');
	const adminEmail = $derived(data.profile?.email || data.user?.email || '');
	const adminInitial = $derived(adminName.charAt(0).toUpperCase());
</script>

<div class="flex min-h-screen bg-background text-foreground">
	<!-- Mobile Backdrop -->
	{#if mobileMenuOpen}
		<div
			class="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm lg:hidden"
			role="presentation"
			onclick={() => (mobileMenuOpen = false)}
		></div>
	{/if}

	<!-- Sidebar Kiri -->
	<aside
		class={cn(
			'fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-border bg-card transition-transform duration-200 lg:static lg:translate-x-0',
			mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
		)}
	>
		<!-- Brand Header -->
		<div class="flex h-14 items-center justify-between border-b border-border px-4">
			<a href="/cerita" class="flex items-center gap-2.5">
				<div
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
				>
					<BookOpen class="h-4 w-4" />
				</div>
				<span class="truncate text-sm font-semibold text-foreground">
					Cerita Sumbawa
				</span>
			</a>
			<button
				type="button"
				onclick={() => (mobileMenuOpen = false)}
				class="rounded-md p-1 text-muted-foreground hover:bg-secondary lg:hidden"
				aria-label="Tutup menu"
			>
				<X class="h-5 w-5" />
			</button>
		</div>

		<!-- Navigation -->
		<nav class="flex-1 space-y-1 px-3 py-4" aria-label="Menu utama">
			{#each navItems as item (item.href)}
				{@const active = isActive(item.href, $page.url.pathname)}
				{@const Icon = item.icon}
				<a
					href={item.href}
					onclick={() => (mobileMenuOpen = false)}
					class={cn(
						'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
						active
							? 'bg-primary text-primary-foreground'
							: 'text-muted-foreground hover:bg-secondary hover:text-foreground'
					)}
				>
					<Icon class="h-4 w-4 shrink-0" />
					<span>{item.label}</span>
				</a>
			{/each}
		</nav>

		<!-- Bottom Logout -->
		<div class="border-t border-border p-3">
			<form
				method="POST"
				action="/logout"
				use:enhance={({ cancel }) => {
					if (loggingOut) {
						cancel();
						return;
					}
					loggingOut = true;
					return async ({ update }) => {
						await update();
						loggingOut = false;
					};
				}}
			>
				<button
					type="submit"
					disabled={loggingOut}
					class="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
				>
					{#if loggingOut}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Keluar...</span>
					{:else}
						<LogOut class="h-4 w-4" />
						<span>Keluar</span>
					{/if}
				</button>
			</form>
		</div>
	</aside>

	<!-- Main Content Wrapper -->
	<div class="flex min-w-0 flex-1 flex-col">
		<!-- Top Header Bar -->
		<header
			class="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/90 px-4 backdrop-blur-sm lg:px-8"
		>
			<div class="flex items-center gap-3">
				<button
					type="button"
					onclick={() => (mobileMenuOpen = true)}
					class="rounded-lg border border-border bg-card p-1.5 text-foreground hover:bg-secondary lg:hidden"
					aria-label="Buka menu"
				>
					<Menu class="h-4 w-4" />
				</button>

				<span class="text-sm font-semibold text-foreground">{currentTitle}</span>
			</div>

			<div class="flex items-center gap-2.5">
				<div class="hidden text-right sm:block">
					<p class="text-sm font-medium leading-tight text-foreground">{adminName}</p>
					{#if adminEmail && adminEmail !== adminName}
						<p class="text-xs text-muted-foreground">{adminEmail}</p>
					{/if}
				</div>
				<div
					class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
				>
					{adminInitial}
				</div>
			</div>
		</header>

		<!-- Page Body -->
		<main class="flex-1 p-4 sm:p-6 lg:p-8">
			{@render children()}
		</main>
	</div>
</div>
