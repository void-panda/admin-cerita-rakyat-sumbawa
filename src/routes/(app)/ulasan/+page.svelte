<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import {
		ArrowDown,
		ArrowUp,
		ArrowUpDown,
		Check,
		CheckCheck,
		ChevronLeft,
		ChevronRight,
		Download,
		Eye,
		Loader2,
		Search,
		Star,
		Trash2,
		X
	} from 'lucide-svelte';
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
	import type { StatusModerasi } from '$lib/types/database';
	import type { PageData } from './$types';
	import type { UlasanItem } from './+page.server';

	let { data }: { data: PageData } = $props();

	let searchQuery = $state('');
	let statusFilter = $state<'semua' | StatusModerasi>('semua');
	let starFilter = $state<string>('semua');
	type SortKey = 'pembaca' | 'cerita' | 'rating' | 'tanggal' | 'status';
	let sortKey = $state<SortKey>('tanggal');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let currentPage = $state(1);
	const pageSize = 10;

	let selectedIds = $state<string[]>([]);
	let detailDialogOpen = $state(false);
	let activeReview = $state<UlasanItem | null>(null);
	let deleteDialogOpen = $state(false);
	let reviewToDelete = $state<UlasanItem | null>(null);

	let submittingAction = $state(false);
	let submittingBulk = $state(false);
	let submittingRowKey = $state<string | null>(null);

	let shownLoadError = $state<string | null>(null);
	$effect(() => {
		if (data.loadError && untrack(() => shownLoadError) !== data.loadError) {
			shownLoadError = data.loadError;
			toast.error(data.loadError);
		}
	});

	// KPI Metrics
	const counts = $derived.by(() => {
		let menunggu = 0;
		let tayang = 0;
		let ditolak = 0;
		let ratingSum = 0;

		for (const item of data.ulasan) {
			if (item.status_moderasi === 'menunggu') menunggu += 1;
			else if (item.status_moderasi === 'tayang') tayang += 1;
			else if (item.status_moderasi === 'ditolak') ditolak += 1;
			ratingSum += item.nilai;
		}

		const total = data.ulasan.length;
		const average = total > 0 ? (ratingSum / total).toFixed(1) : '0.0';

		return { total, menunggu, tayang, ditolak, average };
	});

	const filteredReviews = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const star = starFilter === 'semua' ? null : Number(starFilter);

		const list = data.ulasan.filter((item) => {
			if (statusFilter !== 'semua' && item.status_moderasi !== statusFilter) return false;
			if (star !== null && item.nilai !== star) return false;
			if (!q) return true;

			const nama = item.profile?.nama.toLowerCase() ?? '';
			const email = item.profile?.email.toLowerCase() ?? '';
			const judul = item.cerita?.judul.toLowerCase() ?? '';
			const komentar = item.komentar?.toLowerCase() ?? '';

			return nama.includes(q) || email.includes(q) || judul.includes(q) || komentar.includes(q);
		});

		const dir = sortDir === 'asc' ? 1 : -1;
		return [...list].sort((a, b) => {
			if (sortKey === 'pembaca') {
				return (a.profile?.nama ?? '').localeCompare(b.profile?.nama ?? '', 'id') * dir;
			}
			if (sortKey === 'cerita') {
				return (a.cerita?.judul ?? '').localeCompare(b.cerita?.judul ?? '', 'id') * dir;
			}
			if (sortKey === 'rating') {
				return (a.nilai - b.nilai) * dir;
			}
			if (sortKey === 'status') {
				return a.status_moderasi.localeCompare(b.status_moderasi, 'id') * dir;
			}
			return a.created_at.localeCompare(b.created_at) * dir;
		});
	});

	const totalPages = $derived(Math.max(1, Math.ceil(filteredReviews.length / pageSize)));

	const paginatedReviews = $derived.by(() => {
		const safePage = Math.min(currentPage, totalPages);
		const start = (safePage - 1) * pageSize;
		return filteredReviews.slice(start, start + pageSize);
	});

	const allPageSelected = $derived(
		paginatedReviews.length > 0 && paginatedReviews.every((r) => selectedIds.includes(r.id))
	);

	$effect(() => {
		searchQuery;
		statusFilter;
		starFilter;
		currentPage = 1;
	});

	function toggleSort(key: SortKey) {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = key === 'tanggal' || key === 'rating' ? 'desc' : 'asc';
		}
		currentPage = 1;
	}

	function toggleSelectAll() {
		if (allPageSelected) {
			const pageIds = new Set(paginatedReviews.map((r) => r.id));
			selectedIds = selectedIds.filter((id) => !pageIds.has(id));
		} else {
			const merged = new Set(selectedIds);
			for (const r of paginatedReviews) {
				merged.add(r.id);
			}
			selectedIds = Array.from(merged);
		}
	}

	function toggleSelectOne(id: string) {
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

	function openDetail(item: UlasanItem) {
		activeReview = item;
		detailDialogOpen = true;
	}

	function openDeleteConfirm(item: UlasanItem) {
		reviewToDelete = item;
		deleteDialogOpen = true;
	}

	function exportCsv() {
		const headers = ['ID', 'Pembaca', 'Email', 'Judul Cerita', 'Rating', 'Komentar', 'Status', 'Waktu'];
		const rows = filteredReviews.map((r) => [
			r.id,
			r.profile?.nama ?? 'Pembaca',
			r.profile?.email ?? '',
			r.cerita?.judul ?? '-',
			String(r.nilai),
			(r.komentar ?? '').replace(/"/g, '""'),
			r.status_moderasi,
			r.created_at
		]);

		const csvContent = [
			headers.join(','),
			...rows.map((cols) => cols.map((c) => `"${c}"`).join(','))
		].join('\n');

		const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `laporan-ulasan-${new Date().toISOString().slice(0, 10)}.csv`;
		link.click();
		URL.revokeObjectURL(url);
		toast.success('Laporan CSV berhasil diunduh.');
	}
</script>

<svelte:head>
	<title>Ulasan — Admin</title>
</svelte:head>

<div class="mx-auto max-w-7xl space-y-5">
	<!-- Header -->
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<h1 class="text-2xl font-semibold tracking-tight text-foreground">Ulasan Pembaca</h1>

		<div class="flex items-center gap-2">
			<Button
				type="button"
				variant="outline"
				size="sm"
				onclick={exportCsv}
				disabled={filteredReviews.length === 0}
			>
				<Download class="h-4 w-4" />
				<span>Ekspor CSV</span>
			</Button>
		</div>
	</div>

	<!-- Ringkasan Statistik Ringkas -->
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Menunggu</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-amber-700">{counts.menunggu}</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Tayang</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">{counts.tayang}</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Ditolak</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-destructive">{counts.ditolak}</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Rata-Rata</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">
				{counts.average} <span class="text-sm font-normal text-muted-foreground">/ 5.0</span>
			</p>
		</div>
	</div>

	<!-- Toolbar: 1 Baris Fokus -->
	<div class="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
		<div class="flex flex-wrap items-center gap-2">
			<div class="relative w-full sm:w-64">
				<Search
					class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
				/>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder="Cari pembaca, cerita, atau komentar..."
					class="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				/>
			</div>

			<div class="w-full sm:w-48">
				<Select
					bind:value={statusFilter}
					class="h-9 text-xs"
					aria-label="Filter status moderasi"
				>
					<option value="semua">Semua ({counts.total})</option>
					<option value="menunggu">Menunggu ({counts.menunggu})</option>
					<option value="tayang">Tayang ({counts.tayang})</option>
					<option value="ditolak">Ditolak ({counts.ditolak})</option>
				</Select>
			</div>
		</div>

		<div class="w-full sm:w-40">
			<Select bind:value={starFilter} class="h-9 text-xs" aria-label="Filter rating bintang">
				<option value="semua">Semua Bintang</option>
				<option value="5">5 Bintang</option>
				<option value="4">4 Bintang</option>
				<option value="3">3 Bintang</option>
				<option value="2">2 Bintang</option>
				<option value="1">1 Bintang</option>
			</Select>
		</div>
	</div>

	<!-- Bulk Selection Bar -->
	{#if selectedIds.length > 0}
		<div
			class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/70 px-3.5 py-2 text-sm"
		>
			<span class="font-medium tabular-nums text-foreground">
				{selectedIds.length} ulasan dipilih
			</span>
			<div class="flex items-center gap-2">
				<form
					method="POST"
					action="?/bulkApprove"
					use:enhance={({ cancel }) => {
						if (submittingBulk) {
							cancel();
							return;
						}
						submittingBulk = true;
						return async ({ result, update }) => {
							await update();
							submittingBulk = false;
							if (result.type === 'success') {
								const msg =
									(result.data as { message?: string } | undefined)?.message ??
									'Ulasan terpilih disetujui.';
								toast.success(msg);
								selectedIds = [];
							} else if (result.type === 'failure') {
								const msg =
									(result.data as { message?: string } | undefined)?.message ??
									'Gagal menyetujui ulasan.';
								toast.error(msg);
							}
						};
					}}
				>
					<input type="hidden" name="reviewIds" value={selectedIds.join(',')} />
					<Button type="submit" size="sm" disabled={submittingBulk}>
						{#if submittingBulk}
							<Loader2 class="h-3.5 w-3.5 animate-spin" />
							<span>Menyetujui...</span>
						{:else}
							<CheckCheck class="h-3.5 w-3.5" />
							<span>Setujui Terpilih</span>
						{/if}
					</Button>
				</form>

				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => (selectedIds = [])}
					disabled={submittingBulk}
				>
					<X class="h-3.5 w-3.5" />
					<span>Batal</span>
				</Button>
			</div>
		</div>
	{/if}

	<!-- Reviews Table -->
	<Card class="overflow-hidden">
		<CardContent class="p-0">
			{#if paginatedReviews.length === 0}
				<div class="flex flex-col items-center justify-center px-6 py-12 text-center">
					<p class="text-sm font-medium text-foreground">Tidak ada ulasan ditemukan</p>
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
									aria-label="Pilih semua ulasan di halaman ini"
								/>
							</TableHead>
							<TableHead>
								<button
									type="button"
									onclick={() => toggleSort('pembaca')}
									class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
								>
									<span>Pembaca</span>
									{#if sortKey === 'pembaca'}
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
									onclick={() => toggleSort('cerita')}
									class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
								>
									<span>Cerita</span>
									{#if sortKey === 'cerita'}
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
									onclick={() => toggleSort('rating')}
									class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
								>
									<span>Rating</span>
									{#if sortKey === 'rating'}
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
							<TableHead>Ulasan</TableHead>
							<TableHead>
								<button
									type="button"
									onclick={() => toggleSort('tanggal')}
									class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
								>
									<span>Tanggal</span>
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
							<TableHead class="text-right">Aksi</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{#each paginatedReviews as item (item.id)}
							{@const namaPembaca = item.profile?.nama ?? 'Pembaca'}
							<TableRow class={selectedIds.includes(item.id) ? 'bg-primary/5' : ''}>
								<TableCell>
									<input
										type="checkbox"
										checked={selectedIds.includes(item.id)}
										onchange={() => toggleSelectOne(item.id)}
										class="h-4 w-4 rounded border-input accent-primary"
										aria-label="Pilih ulasan dari {namaPembaca}"
									/>
								</TableCell>

								<TableCell class="max-w-[160px] truncate font-medium text-foreground">
									{namaPembaca}
								</TableCell>

								<TableCell class="max-w-[180px] truncate text-sm text-muted-foreground">
									{item.cerita?.judul ?? '-'}
								</TableCell>

								<TableCell class="whitespace-nowrap">
									<span class="inline-flex items-center gap-1 text-sm font-medium tabular-nums text-foreground">
										<Star class="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
										{item.nilai.toFixed(1)}
									</span>
								</TableCell>

								<TableCell class="max-w-[220px]">
									<button
										type="button"
										onclick={() => openDetail(item)}
										class={cn(
											'line-clamp-1 text-left text-xs transition-colors hover:underline',
											item.komentar ? 'text-foreground' : 'italic text-muted-foreground'
										)}
										title="Lihat detail ulasan"
									>
										{item.komentar || 'Tanpa komentar'}
									</button>
								</TableCell>

								<TableCell class="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
									{formatDate(item.created_at)}
								</TableCell>

								<TableCell>
									{#if item.status_moderasi === 'menunggu'}
										<span class="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
											<span class="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
											Menunggu
										</span>
									{:else if item.status_moderasi === 'tayang'}
										<span class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
											<span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
											Tayang
										</span>
									{:else}
										<span class="inline-flex items-center gap-1.5 text-xs font-medium text-destructive">
											<span class="h-1.5 w-1.5 rounded-full bg-destructive"></span>
											Ditolak
										</span>
									{/if}
								</TableCell>

								<TableCell>
									<div class="flex items-center justify-end gap-1">
										<button
											type="button"
											onclick={() => openDetail(item)}
											class="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
											title="Detail"
											aria-label="Lihat detail ulasan"
										>
											<Eye class="h-4 w-4" />
										</button>

										{#if item.status_moderasi !== 'tayang'}
											<form
												method="POST"
												action="?/approve"
												use:enhance={({ cancel }) => {
													if (submittingRowKey !== null) {
														cancel();
														return;
													}
													submittingRowKey = `approve:${item.id}`;
													return async ({ result, update }) => {
														await update();
														submittingRowKey = null;
														if (result.type === 'success') {
															const msg =
																(result.data as { message?: string } | undefined)?.message ??
																'Ulasan disetujui.';
															toast.success(msg);
														} else if (result.type === 'failure') {
															const msg =
																(result.data as { message?: string } | undefined)?.message ??
																'Gagal menyetujui ulasan.';
															toast.error(msg);
														}
													};
												}}
											>
												<input type="hidden" name="reviewId" value={item.id} />
												<button
													type="submit"
													disabled={submittingRowKey !== null || submittingAction}
													class="inline-flex h-8 w-8 items-center justify-center rounded-md text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-50"
													title="Setujui"
													aria-label="Setujui ulasan"
												>
													{#if submittingRowKey === `approve:${item.id}`}
														<Loader2 class="h-4 w-4 animate-spin" />
													{:else}
														<Check class="h-4 w-4" />
													{/if}
												</button>
											</form>
										{/if}

										{#if item.status_moderasi !== 'ditolak'}
											<form
												method="POST"
												action="?/reject"
												use:enhance={({ cancel }) => {
													if (submittingRowKey !== null) {
														cancel();
														return;
													}
													submittingRowKey = `reject:${item.id}`;
													return async ({ result, update }) => {
														await update();
														submittingRowKey = null;
														if (result.type === 'success') {
															const msg =
																(result.data as { message?: string } | undefined)?.message ??
																'Ulasan ditolak.';
															toast.success(msg);
														} else if (result.type === 'failure') {
															const msg =
																(result.data as { message?: string } | undefined)?.message ??
																'Gagal menolak ulasan.';
															toast.error(msg);
														}
													};
												}}
											>
												<input type="hidden" name="reviewId" value={item.id} />
												<button
													type="submit"
													disabled={submittingRowKey !== null || submittingAction}
													class="inline-flex h-8 w-8 items-center justify-center rounded-md text-amber-700 transition-colors hover:bg-amber-50 disabled:opacity-50"
													title="Tolak"
													aria-label="Tolak ulasan"
												>
													{#if submittingRowKey === `reject:${item.id}`}
														<Loader2 class="h-4 w-4 animate-spin" />
													{:else}
														<X class="h-4 w-4" />
													{/if}
												</button>
											</form>
										{/if}

										<button
											type="button"
											disabled={submittingRowKey !== null || submittingAction}
											onclick={() => openDeleteConfirm(item)}
											class="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
											title="Hapus"
											aria-label="Hapus ulasan"
										>
											<Trash2 class="h-4 w-4" />
										</button>
									</div>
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
					{#if filteredReviews.length === 0}
						0 ulasan
					{:else}
						Menampilkan {(currentPage - 1) * pageSize + 1}–{Math.min(
							currentPage * pageSize,
							filteredReviews.length
						)} dari {filteredReviews.length} ulasan
					{/if}
				</p>

				<div class="flex items-center gap-1.5">
					<Button
						variant="outline"
						size="sm"
						disabled={currentPage <= 1}
						onclick={() => (currentPage = Math.max(1, currentPage - 1))}
					>
						<ChevronLeft class="h-3.5 w-3.5" />
						<span>Sebelumnya</span>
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
						size="sm"
						disabled={currentPage >= totalPages}
						onclick={() => (currentPage = Math.min(totalPages, currentPage + 1))}
					>
						<span>Selanjutnya</span>
						<ChevronRight class="h-3.5 w-3.5" />
					</Button>
				</div>
			</div>
		</CardContent>
	</Card>
</div>

<!-- Detail & Moderation Dialog -->
<Dialog bind:open={detailDialogOpen}>
	<DialogContent class="max-w-lg">
		{#if activeReview}
			<DialogHeader>
				<DialogTitle>Detail Ulasan</DialogTitle>
				<DialogDescription>
					Ulasan untuk cerita <strong class="text-foreground">{activeReview.cerita?.judul ?? '-'}</strong>
				</DialogDescription>
			</DialogHeader>

			<div class="space-y-4">
				<div class="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3.5">
					<div class="flex items-center gap-3">
						<div
							class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
						>
							{getInitials(activeReview.profile?.nama ?? 'Pembaca')}
						</div>
						<div class="min-w-0">
							<p class="truncate text-sm font-semibold text-foreground">
								{activeReview.profile?.nama ?? 'Pembaca'}
							</p>
							<p class="truncate text-xs text-muted-foreground">
								{activeReview.profile?.email ?? activeReview.user_id}
							</p>
						</div>
					</div>
					<div class="flex items-center gap-1 tabular-nums">
						<Star class="h-4 w-4 fill-amber-400 text-amber-400" />
						<span class="text-sm font-semibold text-foreground">{activeReview.nilai.toFixed(1)}</span>
					</div>
				</div>

				<div class="rounded-lg border border-border bg-background p-4">
					<p class="mb-1 text-xs font-medium text-muted-foreground">Komentar</p>
					<p class="text-sm leading-relaxed text-foreground">
						{activeReview.komentar || 'Pembaca hanya memberikan rating bintang tanpa komentar.'}
					</p>
				</div>
			</div>

			<DialogFooter class="mt-2 flex-wrap gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => (detailDialogOpen = false)}
					disabled={submittingAction}
				>
					Tutup
				</Button>

				{#if activeReview.status_moderasi !== 'ditolak'}
					<form
						method="POST"
						action="?/reject"
						use:enhance={({ cancel }) => {
							if (submittingAction) {
								cancel();
								return;
							}
							submittingAction = true;
							return async ({ result, update }) => {
								await update();
								submittingAction = false;
								detailDialogOpen = false;
								if (result.type === 'success') {
									const msg =
										(result.data as { message?: string } | undefined)?.message ??
										'Ulasan ditolak.';
									toast.success(msg);
								} else if (result.type === 'failure') {
									const msg =
										(result.data as { message?: string } | undefined)?.message ??
										'Gagal menolak ulasan.';
									toast.error(msg);
								}
							};
						}}
					>
						<input type="hidden" name="reviewId" value={activeReview.id} />
						<Button type="submit" variant="outline" disabled={submittingAction}>
							{#if submittingAction}
								<Loader2 class="h-4 w-4 animate-spin" />
								<span>Memproses...</span>
							{:else}
								<X class="h-4 w-4" />
								<span>Tolak</span>
							{/if}
						</Button>
					</form>
				{/if}

				{#if activeReview.status_moderasi !== 'tayang'}
					<form
						method="POST"
						action="?/approve"
						use:enhance={({ cancel }) => {
							if (submittingAction) {
								cancel();
								return;
							}
							submittingAction = true;
							return async ({ result, update }) => {
								await update();
								submittingAction = false;
								detailDialogOpen = false;
								if (result.type === 'success') {
									const msg =
										(result.data as { message?: string } | undefined)?.message ??
										'Ulasan disetujui.';
									toast.success(msg);
								} else if (result.type === 'failure') {
									const msg =
										(result.data as { message?: string } | undefined)?.message ??
										'Gagal menyetujui ulasan.';
									toast.error(msg);
								}
							};
						}}
					>
						<input type="hidden" name="reviewId" value={activeReview.id} />
						<Button type="submit" disabled={submittingAction}>
							{#if submittingAction}
								<Loader2 class="h-4 w-4 animate-spin" />
								<span>Memproses...</span>
							{:else}
								<Check class="h-4 w-4" />
								<span>Setujui & Tayangkan</span>
							{/if}
						</Button>
					</form>
				{/if}
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>

<!-- Delete Confirmation Dialog -->
<Dialog bind:open={deleteDialogOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>Hapus Ulasan</DialogTitle>
			<DialogDescription>
				Hapus ulasan dari <strong class="text-foreground">{reviewToDelete?.profile?.nama ?? 'Pembaca'}</strong>
				untuk cerita <strong class="text-foreground">{reviewToDelete?.cerita?.judul ?? '-'}</strong>?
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
				action="?/deleteReview"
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
								'Ulasan berhasil dihapus.';
							toast.success(msg);
							if (reviewToDelete) {
								selectedIds = selectedIds.filter((id) => id !== reviewToDelete?.id);
							}
							deleteDialogOpen = false;
							reviewToDelete = null;
						} else if (result.type === 'failure') {
							const msg =
								(result.data as { message?: string } | undefined)?.message ??
								'Gagal menghapus ulasan.';
							toast.error(msg);
						}
					};
				}}
			>
				<input type="hidden" name="reviewId" value={reviewToDelete?.id ?? ''} />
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
