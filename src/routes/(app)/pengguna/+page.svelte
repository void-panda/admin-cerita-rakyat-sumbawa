<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import {
		ArrowDown,
		ArrowUp,
		ArrowUpDown,
		Ban,
		BookOpen,
		Bookmark,
		ChevronLeft,
		ChevronRight,
		Eye,
		Loader2,
		MessageSquare,
		Search,
		Trash2,
		UserCheck,
		X
	} from 'lucide-svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent } from '$lib/components/ui/card';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '$lib/components/ui/dialog';
	import { Input } from '$lib/components/ui/input';
	import { Select } from '$lib/components/ui/select';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '$lib/components/ui/table';
	import { cn } from '$lib/utils';
	import type { PageData } from './$types';
	import type { PenggunaItem } from './+page.server';

	let { data }: { data: PageData } = $props();

	let searchQuery = $state('');
	let statusFilter = $state<'semua' | 'aktif' | 'nonaktif'>('semua');
	type SortKey = 'nama' | 'email' | 'tanggal' | 'status';
	let sortKey = $state<SortKey>('tanggal');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let currentPage = $state(1);
	const pageSize = 10;

	let selectedIds = $state<string[]>([]);
	let selectedUserId = $state<string | null>(null);
	let deleteDialogOpen = $state(false);
	let userToDelete = $state<PenggunaItem | null>(null);
	let mobileDetailOpen = $state(false);
	let submittingAction = $state(false);
	let submittingBulk = $state<'aktif' | 'nonaktif' | null>(null);

	let shownLoadError = $state<string | null>(null);
	$effect(() => {
		if (data.loadError && untrack(() => shownLoadError) !== data.loadError) {
			shownLoadError = data.loadError;
			toast.error(data.loadError);
		}
	});

	const filteredUsers = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const list = data.users.filter((u) => {
			if (statusFilter !== 'semua' && u.status !== statusFilter) return false;
			if (!q) return true;
			return u.nama.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
		});

		const dir = sortDir === 'asc' ? 1 : -1;
		return [...list].sort((a, b) => {
			if (sortKey === 'nama') return a.nama.localeCompare(b.nama, 'id') * dir;
			if (sortKey === 'email') return a.email.localeCompare(b.email, 'id') * dir;
			if (sortKey === 'status') return a.status.localeCompare(b.status, 'id') * dir;
			return a.created_at.localeCompare(b.created_at) * dir;
		});
	});

	const totalPages = $derived(Math.max(1, Math.ceil(filteredUsers.length / pageSize)));

	const paginatedUsers = $derived.by(() => {
		const safePage = Math.min(currentPage, totalPages);
		const start = (safePage - 1) * pageSize;
		return filteredUsers.slice(start, start + pageSize);
	});

	const selectablePageUsers = $derived(
		paginatedUsers.filter((u) => u.id !== data.currentUserId)
	);

	const allPageSelected = $derived(
		selectablePageUsers.length > 0 &&
			selectablePageUsers.every((u) => selectedIds.includes(u.id))
	);

	const selectedUser = $derived.by(() => {
		if (filteredUsers.length === 0) return null;
		const found = filteredUsers.find((u) => u.id === selectedUserId);
		return found ?? filteredUsers[0];
	});

	$effect(() => {
		searchQuery;
		statusFilter;
		currentPage = 1;
	});

	function toggleSort(key: SortKey) {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = key === 'tanggal' ? 'desc' : 'asc';
		}
		currentPage = 1;
	}

	function toggleSelectAll() {
		if (allPageSelected) {
			const pageIds = new Set(selectablePageUsers.map((u) => u.id));
			selectedIds = selectedIds.filter((id) => !pageIds.has(id));
		} else {
			const merged = new Set(selectedIds);
			for (const u of selectablePageUsers) {
				merged.add(u.id);
			}
			selectedIds = Array.from(merged);
		}
	}

	function toggleSelectOne(id: string) {
		if (id === data.currentUserId) return;
		if (selectedIds.includes(id)) {
			selectedIds = selectedIds.filter((item) => item !== id);
		} else {
			selectedIds = [...selectedIds, id];
		}
	}

	function getInitials(name: string): string {
		const parts = name.trim().split(/\s+/);
		if (parts.length === 0 || !parts[0]) return '?';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return (parts[0][0] + parts[1][0]).toUpperCase();
	}

	function formatDate(dateStr: string): string {
		try {
			return new Intl.DateTimeFormat('id-ID', {
				day: '2-digit',
				month: 'short',
				year: 'numeric'
			}).format(new Date(dateStr));
		} catch {
			return dateStr;
		}
	}

	function formatLastActive(dateStr: string | null): string {
		if (!dateStr) return 'Belum ada aktivitas';
		try {
			return (
				new Intl.DateTimeFormat('id-ID', {
					day: '2-digit',
					month: 'short',
					year: 'numeric',
					hour: '2-digit',
					minute: '2-digit'
				}).format(new Date(dateStr)) + ' WITA'
			);
		} catch {
			return dateStr;
		}
	}

	function selectUser(user: PenggunaItem, openMobile = false) {
		selectedUserId = user.id;
		if (openMobile) {
			mobileDetailOpen = true;
		}
	}

	function confirmDelete(user: PenggunaItem) {
		userToDelete = user;
		deleteDialogOpen = true;
	}
</script>

<svelte:head>
	<title>Pengguna — Admin</title>
</svelte:head>

<div class="mx-auto max-w-7xl space-y-5">
	<!-- Page Header + 1-Line Toolbar -->
	<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
		<div class="flex items-baseline gap-2.5">
			<h1 class="text-2xl font-semibold tracking-tight text-foreground">Pengguna</h1>
			<span class="text-sm tabular-nums text-muted-foreground">({filteredUsers.length})</span>
		</div>

		<div class="flex flex-col gap-2 sm:flex-row sm:items-center">
			<div class="relative w-full sm:w-64">
				<Search
					class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
				/>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder="Cari nama atau email..."
					class="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				/>
			</div>

			<div class="w-full sm:w-44">
				<Select
					bind:value={statusFilter}
					class="h-9 text-xs"
					aria-label="Filter status pengguna"
				>
					<option value="semua">Semua Status</option>
					<option value="aktif">Aktif</option>
					<option value="nonaktif">Non-Aktif</option>
				</Select>
			</div>
		</div>
	</div>

	<!-- Bulk Selection Bar -->
	{#if selectedIds.length > 0}
		<div
			class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/70 px-3.5 py-2 text-sm"
		>
			<span class="font-medium tabular-nums text-foreground">
				{selectedIds.length} pengguna dipilih
			</span>
			<div class="flex flex-wrap items-center gap-2">
				<form
					method="POST"
					action="?/bulkStatus"
					use:enhance={({ cancel }) => {
						if (submittingBulk !== null) {
							cancel();
							return;
						}
						submittingBulk = 'aktif';
						return async ({ result, update }) => {
							submittingBulk = null;
							await update();
							if (result.type === 'success') {
								const msg =
									(result.data as { message?: string } | undefined)?.message ??
									'Status pengguna diperbarui.';
								toast.success(msg);
								selectedIds = [];
							} else if (result.type === 'failure') {
								const msg =
									(result.data as { message?: string } | undefined)?.message ??
									'Gagal memperbarui status.';
								toast.error(msg);
							}
						};
					}}
				>
					<input type="hidden" name="userIds" value={selectedIds.join(',')} />
					<input type="hidden" name="nextStatus" value="aktif" />
					<Button type="submit" variant="outline" size="sm" disabled={submittingBulk !== null}>
						{#if submittingBulk === 'aktif'}
							<Loader2 class="h-3.5 w-3.5 animate-spin" />
						{:else}
							<UserCheck class="h-3.5 w-3.5" />
						{/if}
						<span>Aktifkan</span>
					</Button>
				</form>

				<form
					method="POST"
					action="?/bulkStatus"
					use:enhance={({ cancel }) => {
						if (submittingBulk !== null) {
							cancel();
							return;
						}
						submittingBulk = 'nonaktif';
						return async ({ result, update }) => {
							submittingBulk = null;
							await update();
							if (result.type === 'success') {
								const msg =
									(result.data as { message?: string } | undefined)?.message ??
									'Status pengguna diperbarui.';
								toast.success(msg);
								selectedIds = [];
							} else if (result.type === 'failure') {
								const msg =
									(result.data as { message?: string } | undefined)?.message ??
									'Gagal memperbarui status.';
								toast.error(msg);
							}
						};
					}}
				>
					<input type="hidden" name="userIds" value={selectedIds.join(',')} />
					<input type="hidden" name="nextStatus" value="nonaktif" />
					<Button type="submit" variant="outline" size="sm" disabled={submittingBulk !== null}>
						{#if submittingBulk === 'nonaktif'}
							<Loader2 class="h-3.5 w-3.5 animate-spin" />
						{:else}
							<Ban class="h-3.5 w-3.5" />
						{/if}
						<span>Nonaktifkan</span>
					</Button>
				</form>

				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => (selectedIds = [])}
					disabled={submittingBulk !== null}
				>
					<X class="h-3.5 w-3.5" />
					<span>Batal</span>
				</Button>
			</div>
		</div>
	{/if}

	<!-- Main 2-Column Grid -->
	<div class="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
		<!-- Left: Table Card -->
		<Card class="overflow-hidden lg:col-span-8">
			<CardContent class="p-0">
				{#if paginatedUsers.length === 0}
					<div class="flex flex-col items-center justify-center px-6 py-12 text-center">
						<p class="text-sm font-medium text-foreground">Tidak ada pengguna ditemukan</p>
						<p class="mt-1 text-xs text-muted-foreground">
							Ubah kata kunci pencarian atau filter status.
						</p>
					</div>
				{:else}
					<Table>
						<TableHeader>
							<TableRow class="bg-muted/40 hover:bg-muted/40">
								<TableHead class="w-10">
									<input
										type="checkbox"
										checked={allPageSelected}
										onchange={toggleSelectAll}
										class="h-4 w-4 rounded border-input accent-primary"
										aria-label="Pilih semua pengguna di halaman ini"
									/>
								</TableHead>
								<TableHead>
									<button
										type="button"
										onclick={() => toggleSort('nama')}
										class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
									>
										<span>Nama</span>
										{#if sortKey === 'nama'}
											{#if sortDir === 'asc'}
												<ArrowUp class="h-3.5 w-3.5 text-foreground" />
											{:else}
												<ArrowDown class="h-3.5 w-3.5 text-foreground" />
											{/if}
										{:else}
											<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
										{/if}
									</button>
								</TableHead>
								<TableHead>
									<button
										type="button"
										onclick={() => toggleSort('email')}
										class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
									>
										<span>Email</span>
										{#if sortKey === 'email'}
											{#if sortDir === 'asc'}
												<ArrowUp class="h-3.5 w-3.5 text-foreground" />
											{:else}
												<ArrowDown class="h-3.5 w-3.5 text-foreground" />
											{/if}
										{:else}
											<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
										{/if}
									</button>
								</TableHead>
								<TableHead>
									<button
										type="button"
										onclick={() => toggleSort('tanggal')}
										class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
									>
										<span>Terdaftar</span>
										{#if sortKey === 'tanggal'}
											{#if sortDir === 'asc'}
												<ArrowUp class="h-3.5 w-3.5 text-foreground" />
											{:else}
												<ArrowDown class="h-3.5 w-3.5 text-foreground" />
											{/if}
										{:else}
											<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
										{/if}
									</button>
								</TableHead>
								<TableHead>
									<button
										type="button"
										onclick={() => toggleSort('status')}
										class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
									>
										<span>Status</span>
										{#if sortKey === 'status'}
											{#if sortDir === 'asc'}
												<ArrowUp class="h-3.5 w-3.5 text-foreground" />
											{:else}
												<ArrowDown class="h-3.5 w-3.5 text-foreground" />
											{/if}
										{:else}
											<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
										{/if}
									</button>
								</TableHead>
								<TableHead class="w-12 text-right">Detail</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{#each paginatedUsers as user (user.id)}
								{@const isSelected = selectedUser?.id === user.id}
								{@const isSelf = user.id === data.currentUserId}
								<TableRow
									class={cn(
										'cursor-pointer transition-colors',
										isSelected ? 'bg-primary/5 hover:bg-primary/10' : 'hover:bg-secondary/40'
									)}
									onclick={() => selectUser(user)}
								>
									<TableCell onclick={(e) => e.stopPropagation()}>
										<input
											type="checkbox"
											checked={selectedIds.includes(user.id)}
											disabled={isSelf}
											onchange={() => toggleSelectOne(user.id)}
											class="h-4 w-4 rounded border-input accent-primary disabled:opacity-40"
											aria-label="Pilih {user.nama}"
										/>
									</TableCell>
									<TableCell>
										<div class="flex items-center gap-2.5">
											<div
												class={cn(
													'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
													isSelected
														? 'bg-primary text-primary-foreground'
														: 'bg-secondary text-foreground'
												)}
											>
												{getInitials(user.nama)}
											</div>
											<span class="truncate font-medium text-foreground">
												{user.nama}{user.role === 'admin' ? ' (Admin)' : ''}
											</span>
										</div>
									</TableCell>
									<TableCell class="max-w-[190px] truncate text-sm text-muted-foreground">
										{user.email}
									</TableCell>
									<TableCell class="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
										{formatDate(user.created_at)}
									</TableCell>
									<TableCell>
										{#if user.status === 'aktif'}
											<span class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
												<span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
												Aktif
											</span>
										{:else}
											<span class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
												<span class="h-1.5 w-1.5 rounded-full bg-slate-400"></span>
												Non-Aktif
											</span>
										{/if}
									</TableCell>
									<TableCell class="text-right">
										<button
											type="button"
											onclick={(e) => {
												e.stopPropagation();
												selectUser(user, true);
											}}
											class="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
											aria-label="Lihat detail {user.nama}"
											title="Detail"
										>
											<Eye class="h-4 w-4" />
										</button>
									</TableCell>
								</TableRow>
							{/each}
						</TableBody>
					</Table>
				{/if}

				<!-- Pagination Footer -->
				<div
					class="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row"
				>
					<p class="text-xs tabular-nums text-muted-foreground">
						{#if filteredUsers.length === 0}
							0 pengguna
						{:else}
							Menampilkan {(currentPage - 1) * pageSize + 1}–{Math.min(
								currentPage * pageSize,
								filteredUsers.length
							)} dari {filteredUsers.length} pengguna
						{/if}
					</p>

					<div class="flex items-center gap-1.5">
						<Button
							variant="outline"
							size="icon"
							class="h-8 w-8"
							disabled={currentPage <= 1}
							onclick={() => (currentPage = Math.max(1, currentPage - 1))}
							aria-label="Halaman sebelumnya"
						>
							<ChevronLeft class="h-4 w-4" />
						</Button>

						{#each Array.from({ length: totalPages }, (_, i) => i + 1) as pageNum (pageNum)}
							<button
								type="button"
								onclick={() => (currentPage = pageNum)}
								class={cn(
									'flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-xs font-medium tabular-nums transition-colors',
									currentPage === pageNum
										? 'bg-primary text-primary-foreground'
										: 'border border-border bg-card text-foreground hover:bg-secondary'
								)}
							>
								{pageNum}
							</button>
						{/each}

						<Button
							variant="outline"
							size="icon"
							class="h-8 w-8"
							disabled={currentPage >= totalPages}
							onclick={() => (currentPage = Math.min(totalPages, currentPage + 1))}
							aria-label="Halaman berikutnya"
						>
							<ChevronRight class="h-4 w-4" />
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>

		<!-- Right: Detail Panel (Desktop Sticky) -->
		<div class="hidden lg:col-span-4 lg:block">
			{#if selectedUser}
				{@const isSelf = selectedUser.id === data.currentUserId}
				<Card class="sticky top-20">
					<CardContent class="space-y-4 p-5">
						<div class="flex items-center gap-3.5">
							<div
								class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 text-base font-semibold text-primary"
							>
								{getInitials(selectedUser.nama)}
							</div>
							<div class="min-w-0 flex-1">
								<h2 class="truncate text-base font-semibold text-foreground">{selectedUser.nama}</h2>
								<p class="truncate text-xs text-muted-foreground">{selectedUser.email}</p>
								<div class="mt-1 flex items-center gap-1.5">
									<Badge variant={selectedUser.status === 'aktif' ? 'success' : 'secondary'}>
										{selectedUser.status === 'aktif' ? 'Aktif' : 'Non-Aktif'}
									</Badge>
									<Badge variant="outline" class="capitalize">{selectedUser.role}</Badge>
								</div>
							</div>
						</div>

						<div class="space-y-2 rounded-lg border border-border bg-background p-3 text-xs">
							<div class="flex items-center justify-between gap-2">
								<span class="text-muted-foreground">Bergabung</span>
								<span class="font-medium tabular-nums text-foreground">
									{formatDate(selectedUser.created_at)}
								</span>
							</div>
							<div class="flex items-center justify-between gap-2">
								<span class="text-muted-foreground">Terakhir Aktif</span>
								<span class="font-medium tabular-nums text-foreground">
									{formatLastActive(selectedUser.stats.terakhirAktif)}
								</span>
							</div>
						</div>

						<div class="grid grid-cols-3 gap-2">
							<div class="rounded-lg border border-border bg-background p-2.5 text-center">
								<BookOpen class="mx-auto mb-1 h-4 w-4 text-primary" />
								<p class="text-base font-semibold tabular-nums text-foreground">
									{selectedUser.stats.ceritaDibaca}
								</p>
								<p class="text-[11px] text-muted-foreground">Dibaca</p>
							</div>
							<div class="rounded-lg border border-border bg-background p-2.5 text-center">
								<Bookmark class="mx-auto mb-1 h-4 w-4 text-amber-600" />
								<p class="text-base font-semibold tabular-nums text-foreground">
									{selectedUser.stats.ceritaFavorit}
								</p>
								<p class="text-[11px] text-muted-foreground">Favorit</p>
							</div>
							<div class="rounded-lg border border-border bg-background p-2.5 text-center">
								<MessageSquare class="mx-auto mb-1 h-4 w-4 text-sky-600" />
								<p class="text-base font-semibold tabular-nums text-foreground">
									{selectedUser.stats.ulasanDikirim}
								</p>
								<p class="text-[11px] text-muted-foreground">Ulasan</p>
							</div>
						</div>

						{#if isSelf}
							<p class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-800">
								Akun administrator yang sedang aktif.
							</p>
						{:else}
							<div class="grid grid-cols-2 gap-2.5 pt-1">
								<form
									method="POST"
									action="?/toggleStatus"
									use:enhance={({ cancel }) => {
										if (submittingAction) {
											cancel();
											return;
										}
										submittingAction = true;
										return async ({ result, update }) => {
											await update();
											submittingAction = false;
											if (result.type === 'success') {
												const msg =
													(result.data as { message?: string } | undefined)?.message ??
													'Status akun diperbarui.';
												toast.success(msg);
											} else if (result.type === 'failure') {
												const msg =
													(result.data as { message?: string } | undefined)?.message ??
													'Gagal memperbarui status akun.';
												toast.error(msg);
											}
										};
									}}
								>
									<input type="hidden" name="userId" value={selectedUser.id} />
									<input
										type="hidden"
										name="nextStatus"
										value={selectedUser.status === 'aktif' ? 'nonaktif' : 'aktif'}
									/>
									<Button
										type="submit"
										variant="outline"
										size="sm"
										class="w-full"
										disabled={submittingAction}
									>
										{#if submittingAction}
											<Loader2 class="h-3.5 w-3.5 animate-spin" />
											<span>Memproses...</span>
										{:else if selectedUser.status === 'aktif'}
											<Ban class="h-3.5 w-3.5" />
											<span>Blokir</span>
										{:else}
											<UserCheck class="h-3.5 w-3.5" />
											<span>Aktifkan</span>
										{/if}
									</Button>
								</form>

								<Button
									type="button"
									variant="destructive"
									size="sm"
									class="w-full"
									disabled={submittingAction}
									onclick={() => confirmDelete(selectedUser)}
								>
									<Trash2 class="h-3.5 w-3.5" />
									<span>Hapus</span>
								</Button>
							</div>
						{/if}
					</CardContent>
				</Card>
			{:else}
				<Card>
					<CardContent class="p-8 text-center text-sm text-muted-foreground">
						Pilih pengguna dari daftar untuk melihat detail.
					</CardContent>
				</Card>
			{/if}
		</div>
	</div>
</div>

<!-- Mobile Detail Dialog -->
<Dialog bind:open={mobileDetailOpen}>
	<DialogContent class="max-w-md lg:hidden">
		{#if selectedUser}
			{@const isSelf = selectedUser.id === data.currentUserId}
			<DialogHeader>
				<DialogTitle>Detail Pengguna</DialogTitle>
				<DialogDescription>Informasi akun dan aktivitas pembaca.</DialogDescription>
			</DialogHeader>

			<div class="space-y-4">
				<div class="flex items-center gap-3">
					<div
						class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 text-base font-semibold text-primary"
					>
						{getInitials(selectedUser.nama)}
					</div>
					<div class="min-w-0">
						<p class="truncate font-semibold text-foreground">{selectedUser.nama}</p>
						<p class="truncate text-xs text-muted-foreground">{selectedUser.email}</p>
						<div class="mt-1 flex items-center gap-1.5">
							<Badge variant={selectedUser.status === 'aktif' ? 'success' : 'secondary'}>
								{selectedUser.status === 'aktif' ? 'Aktif' : 'Non-Aktif'}
							</Badge>
							<Badge variant="outline" class="capitalize">{selectedUser.role}</Badge>
						</div>
					</div>
				</div>

				<div class="space-y-2 rounded-lg border border-border bg-background p-3 text-xs">
					<div class="flex justify-between">
						<span class="text-muted-foreground">Bergabung</span>
						<span class="font-medium tabular-nums">{formatDate(selectedUser.created_at)}</span>
					</div>
					<div class="flex justify-between">
						<span class="text-muted-foreground">Terakhir Aktif</span>
						<span class="font-medium tabular-nums">
							{formatLastActive(selectedUser.stats.terakhirAktif)}
						</span>
					</div>
				</div>

				<div class="grid grid-cols-3 gap-2 text-center">
					<div class="rounded-lg border border-border bg-background p-2.5">
						<p class="text-base font-semibold tabular-nums">{selectedUser.stats.ceritaDibaca}</p>
						<p class="text-[11px] text-muted-foreground">Dibaca</p>
					</div>
					<div class="rounded-lg border border-border bg-background p-2.5">
						<p class="text-base font-semibold tabular-nums">{selectedUser.stats.ceritaFavorit}</p>
						<p class="text-[11px] text-muted-foreground">Favorit</p>
					</div>
					<div class="rounded-lg border border-border bg-background p-2.5">
						<p class="text-base font-semibold tabular-nums">{selectedUser.stats.ulasanDikirim}</p>
						<p class="text-[11px] text-muted-foreground">Ulasan</p>
					</div>
				</div>
			</div>

			{#if !isSelf}
				<DialogFooter class="mt-2 gap-2 sm:justify-between">
					<form
						method="POST"
						action="?/toggleStatus"
						class="flex-1"
						use:enhance={({ cancel }) => {
							if (submittingAction) {
								cancel();
								return;
							}
							submittingAction = true;
							return async ({ result, update }) => {
								await update();
								submittingAction = false;
								mobileDetailOpen = false;
								if (result.type === 'success') {
									const msg =
										(result.data as { message?: string } | undefined)?.message ??
										'Status akun diperbarui.';
									toast.success(msg);
								} else if (result.type === 'failure') {
									const msg =
										(result.data as { message?: string } | undefined)?.message ??
										'Gagal memperbarui status.';
									toast.error(msg);
								}
							};
						}}
					>
						<input type="hidden" name="userId" value={selectedUser.id} />
						<input
							type="hidden"
							name="nextStatus"
							value={selectedUser.status === 'aktif' ? 'nonaktif' : 'aktif'}
						/>
						<Button type="submit" variant="outline" class="w-full" disabled={submittingAction}>
							{#if submittingAction}
								<Loader2 class="h-4 w-4 animate-spin" />
								<span>Memproses...</span>
							{:else}
								<span>{selectedUser.status === 'aktif' ? 'Blokir Akun' : 'Aktifkan Akun'}</span>
							{/if}
						</Button>
					</form>

					<Button
						type="button"
						variant="destructive"
						class="flex-1"
						disabled={submittingAction}
						onclick={() => {
							mobileDetailOpen = false;
							confirmDelete(selectedUser);
						}}
					>
						Hapus Akun
					</Button>
				</DialogFooter>
			{/if}
		{/if}
	</DialogContent>
</Dialog>

<!-- Delete Confirmation Dialog -->
<Dialog bind:open={deleteDialogOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>Hapus Akun</DialogTitle>
			<DialogDescription>
				Hapus akun <strong class="text-foreground">{userToDelete?.nama}</strong>
				({userToDelete?.email})? Tindakan ini tidak dapat dibatalkan.
			</DialogDescription>
		</DialogHeader>

		<DialogFooter class="mt-2">
			<Button
				type="button"
				variant="outline"
				onclick={() => (deleteDialogOpen = false)}
				disabled={submittingAction}
			>
				Batal
			</Button>

			<form
				method="POST"
				action="?/deleteUser"
				use:enhance={({ cancel }) => {
					if (submittingAction) {
						cancel();
						return;
					}
					submittingAction = true;
					return async ({ result, update }) => {
						await update();
						submittingAction = false;
						if (result.type === 'success') {
							const msg =
								(result.data as { message?: string } | undefined)?.message ??
								'Akun berhasil dihapus.';
							toast.success(msg);
							if (userToDelete) {
								selectedIds = selectedIds.filter((id) => id !== userToDelete?.id);
							}
							deleteDialogOpen = false;
							userToDelete = null;
						} else if (result.type === 'failure') {
							const msg =
								(result.data as { message?: string } | undefined)?.message ??
								'Gagal menghapus akun.';
							toast.error(msg);
						}
					};
				}}
			>
				<input type="hidden" name="userId" value={userToDelete?.id ?? ''} />
				<Button type="submit" variant="destructive" disabled={submittingAction}>
					{#if submittingAction}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Menghapus...</span>
					{:else}
						<span>Ya, Hapus</span>
					{/if}
				</Button>
			</form>
		</DialogFooter>
	</DialogContent>
</Dialog>
