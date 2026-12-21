<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { BookOpen, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';

	let { data, form } = $props();

	let email = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let submitting = $state(false);
	let shownInitialError = $state<string | null>(null);

	$effect(() => {
		if (form?.email !== undefined) {
			email = form.email;
		}
	});

	$effect(() => {
		const initialErr = data.initialError;
		if (initialErr && untrack(() => shownInitialError) !== initialErr) {
			shownInitialError = initialErr;
			toast.error(initialErr);
		}
	});
</script>

<svelte:head>
	<title>Masuk Admin — Cerita Rakyat Sumbawa</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background px-4 py-12">
	<Card class="w-full max-w-[400px] rounded-xl border-border bg-card shadow-sm">
		<CardContent class="p-7">
			<div class="mb-6 flex flex-col items-center text-center">
				<div
					class="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary"
				>
					<BookOpen class="h-5 w-5" />
				</div>
				<h1 class="text-xl font-semibold tracking-tight text-foreground">
					Masuk Panel Admin
				</h1>
				<p class="mt-1 text-sm text-muted-foreground">
					Cerita Rakyat Sumbawa
				</p>
			</div>

			<form
				method="POST"
				novalidate
				use:enhance={({ cancel }) => {
					if (submitting) {
						cancel();
						return;
					}
					submitting = true;
					return async ({ result, update }) => {
						if (result.type === 'failure') {
							const msg =
								(result.data as { error?: string } | undefined)?.error ??
								'Gagal masuk. Periksa kembali kredensial Anda.';
							toast.error(msg);
						} else if (result.type === 'redirect') {
							toast.success('Berhasil masuk.');
						}
						await update();
						submitting = false;
					};
				}}
				class="space-y-4"
			>
				<div class="space-y-1.5">
					<Label for="email" class="text-xs font-medium text-foreground">
						Email
					</Label>
					<div class="relative">
						<Mail
							class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
						/>
						<Input
							id="email"
							name="email"
							type="email"
							autocomplete="email"
							placeholder="admin@ceritarakyatsumbawa.id"
							bind:value={email}
							disabled={submitting}
							class="h-10 pl-9 text-sm"
						/>
					</div>
				</div>

				<div class="space-y-1.5">
					<Label for="password" class="text-xs font-medium text-foreground">
						Kata Sandi
					</Label>
					<div class="relative">
						<Lock
							class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
						/>
						<Input
							id="password"
							name="password"
							type={showPassword ? 'text' : 'password'}
							autocomplete="current-password"
							placeholder="••••••••"
							bind:value={password}
							disabled={submitting}
							class="h-10 pl-9 pr-9 text-sm"
						/>
						<button
							type="button"
							onclick={() => (showPassword = !showPassword)}
							class="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
							aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
							tabindex={-1}
						>
							{#if showPassword}
								<EyeOff class="h-4 w-4" />
							{:else}
								<Eye class="h-4 w-4" />
							{/if}
						</button>
					</div>
				</div>

				<Button
					type="submit"
					disabled={submitting}
					class="mt-2 h-10 w-full text-sm font-medium"
				>
					{#if submitting}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Memproses...</span>
					{:else}
						<span>Masuk</span>
					{/if}
				</Button>
			</form>
		</CardContent>
	</Card>
</div>
