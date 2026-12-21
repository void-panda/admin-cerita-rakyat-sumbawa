<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import {
		ArrowDown,
		ArrowUp,
		ArrowUpDown,
		Loader2,
		Pencil,
		Plus,
		Search,
		Tags,
		Trash2,
		X
	} from 'lucide-svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '$lib/components/ui/dialog';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Select } from '$lib/components/ui/select';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '$lib/components/ui/table';
	import { Textarea } from '$lib/components/ui/textarea';
	import type { Kategori } from '$lib/types/database';

	let { data } = $props();

	const kategoriList = $derived((data.kategoriList ?? []) as Kategori[]);
	const ceritaCounts = $derived((data.ceritaCounts ?? {}) as Record<string, number>);

	// Filter, sort & selection state
	let searchQuery = $state('');
	let usageFilter = $state<'all' | 'used' | 'unused'>('all');
	type SortKey = 'urutan' | 'nama' | 'slug' | 'cerita';
	let sortKey = $state<SortKey>('urutan');
	let sortDir = $state<'asc' | 'desc'>('asc');

	let selectedIds = $state<string[]>([]);
	let bulkDeleteModalOpen = $state(false);
	let submittingBulk = $state(false);

	// Form modal state
	let formModalOpen = $state(false);
	let formMode = $state<'create' | 'edit'>('create');
	let slugManuallyEdited = $state(false);
	let submittingForm = $state(false);

	let formId = $state('');
	let formNama = $state('');
	let formSlug = $state('');
	let formDeskripsi = $state('');
	let formIkon = $state('');
	let formUrutan = $state<number>(0);
	let clientErrors = $state<Record<string, string>>({});

	// Delete modal state
	let deleteModalOpen = $state(false);
	let deleteTarget = $state<Kategori | null>(null);
	let submittingDelete = $state(false);

	let shownLoadError = $state<string | null>(null);
	$effect(() => {
		if (data.loadError && untrack(() => shownLoadError) !== data.loadError) {
			shownLoadError = data.loadError;
			toast.error(data.loadError);
		}
	});

	function getCeritaCount(id: string): number {
		return ceritaCounts[id] ?? 0;
	}

	const usedKategoriCount = $derived(
		kategoriList.filter((k) => getCeritaCount(k.id) > 0).length
	);
	const totalLinkedStories = $derived(
		kategoriList.reduce((sum, k) => sum + getCeritaCount(k.id), 0)
	);

	const filteredKategori = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const filtered = kategoriList.filter((item) => {
			const matchesSearch =
				!q ||
				item.nama.toLowerCase().includes(q) ||
				item.slug.toLowerCase().includes(q) ||
				(item.deskripsi ?? '').toLowerCase().includes(q);
			const count = getCeritaCount(item.id);
			const matchesUsage =
				usageFilter === 'all' ||
				(usageFilter === 'used' && count > 0) ||
				(usageFilter === 'unused' && count === 0);
			return matchesSearch && matchesUsage;
		});

		const dir = sortDir === 'asc' ? 1 : -1;
		return [...filtered].sort((a, b) => {
			switch (sortKey) {
				case 'nama':
					return a.nama.localeCompare(b.nama, 'id') * dir;
				case 'slug':
					return a.slug.localeCompare(b.slug, 'id') * dir;
				case 'cerita':
					return (getCeritaCount(a.id) - getCeritaCount(b.id)) * dir;
				case 'urutan':
				default:
					return (Number(a.urutan) - Number(b.urutan)) * dir;
			}
		});
	});

	function toggleSort(key: SortKey) {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = key === 'cerita' ? 'desc' : 'asc';
		}
	}

	const allVisibleSelected = $derived(
		filteredKategori.length > 0 &&
			filteredKategori.every((item) => selectedIds.includes(item.id))
	);

	function toggleSelectAll() {
		if (allVisibleSelected) {
			const visibleSet = new Set(filteredKategori.map((k) => k.id));
			selectedIds = selectedIds.filter((id) => !visibleSet.has(id));
		} else {
			const next = new Set(selectedIds);
			for (const k of filteredKategori) next.add(k.id);
			selectedIds = Array.from(next);
		}
	}

	function toggleRow(id: string) {
		if (selectedIds.includes(id)) {
			selectedIds = selectedIds.filter((x) => x !== id);
		} else {
			selectedIds = [...selectedIds, id];
		}
	}

	function slugify(text: string): string {
		return text
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9\s-]/g, '')
			.replace(/\s+/g, '-')
			.replace(/-+/g, '-')
			.replace(/^-|-$/g, '');
	}

	function openCreateModal() {
		formMode = 'create';
		slugManuallyEdited = false;
		formId = '';
		formNama = '';
		formSlug = '';
		formDeskripsi = '';
		formIkon = '';
		formUrutan = kategoriList.length + 1;
		clientErrors = {};
		formModalOpen = true;
	}

	function openEditModal(kat: Kategori) {
		formMode = 'edit';
		slugManuallyEdited = true;
		formId = kat.id;
		formNama = kat.nama;
		formSlug = kat.slug;
		formDeskripsi = kat.deskripsi ?? '';
		formIkon = kat.ikon ?? '';
		formUrutan = kat.urutan ?? 0;
		clientErrors = {};
		formModalOpen = true;
	}

	function openDeleteModal(kat: Kategori) {
		deleteTarget = kat;
		deleteModalOpen = true;
	}

	function validateClient(): boolean {
		const errs: Record<string, string> = {};
		if (!formNama.trim()) errs.nama = 'Nama kategori wajib diisi.';
		else if (formNama.trim().length < 2) errs.nama = 'Nama kategori minimal 2 karakter.';
		if (!formSlug.trim()) errs.slug = 'Slug kategori wajib diisi.';
		if (Number.isNaN(Number(formUrutan)) || Number(formUrutan) < 0) {
			errs.urutan = 'Urutan minimal 0.';
		}
		clientErrors = errs;
		return Object.keys(errs).length === 0;
	}
</script>

<svelte:head>
	<title>Kategori Cerita — Admin Cerita Rakyat Sumbawa</title>
</svelte:head>

<div class="space-y-6">
	<!-- Page Heading -->
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<h1 class="text-2xl font-semibold tracking-tight text-foreground">Kategori Cerita</h1>
		<Button type="button" size="sm" onclick={openCreateModal}>
			<Plus class="h-4 w-4" />
			<span>Tambah Kategori</span>
		</Button>
	</div>

	<!-- Stat Strip -->
	<div class="grid grid-cols-3 gap-3">
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Total Kategori</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">
				{kategoriList.length}
			</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Aktif Digunakan</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
				{usedKategoriCount}
			</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Cerita Terhubung</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">
				{totalLinkedStories}
			</p>
		</div>
	</div>

	<!-- Toolbar: Search + Select Filter -->
	<div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
		<div class="relative w-full sm:w-72">
			<Search
				class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
			/>
			<Input
				type="search"
				placeholder="Cari nama atau slug kategori..."
				bind:value={searchQuery}
				class="h-9 pl-9 text-sm"
				aria-label="Cari kategori"
			/>
		</div>

		<div class="w-full sm:w-48">
			<Select
				bind:value={usageFilter}
				class="h-9 text-xs"
				aria-label="Filter penggunaan kategori"
			>
				<option value="all">Semua Kategori ({kategoriList.length})</option>
				<option value="used">Digunakan Cerita ({usedKategoriCount})</option>
				<option value="unused">
					Belum Digunakan ({kategoriList.length - usedKategoriCount})
				</option>
			</Select>
		</div>
	</div>

	<!-- Bulk Action Bar -->
	{#if selectedIds.length > 0}
		<div
			class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/70 px-3.5 py-2 text-sm"
		>
			<span class="font-medium tabular-nums text-foreground">
				{selectedIds.length} kategori dipilih
			</span>
			<div class="flex items-center gap-2">
				<Button
					type="button"
					variant="destructive"
					size="sm"
					onclick={() => (bulkDeleteModalOpen = true)}
					disabled={submittingBulk}
				>
					<Trash2 class="h-3.5 w-3.5" />
					<span>Hapus Terpilih</span>
				</Button>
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

	<!-- Kategori Table -->
	<Card class="overflow-hidden">
		<Table>
			<TableHeader>
				<TableRow class="bg-muted/40 hover:bg-muted/40">
					<TableHead class="w-10">
						<input
							type="checkbox"
							checked={allVisibleSelected}
							onchange={toggleSelectAll}
							aria-label="Pilih semua kategori"
							class="h-4 w-4 rounded border-input accent-primary"
						/>
					</TableHead>
					<TableHead class="w-20">
						<button
							type="button"
							onclick={() => toggleSort('urutan')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Urutan</span>
							{#if sortKey === 'urutan'}
								{#if sortDir === 'asc'}
									<ArrowUp class="h-3.5 w-3.5 text-primary" />
								{:else}
									<ArrowDown class="h-3.5 w-3.5 text-primary" />
								{/if}
							{:else}
								<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
							{/if}
						</button>
					</TableHead>
					<TableHead>
						<button
							type="button"
							onclick={() => toggleSort('nama')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Nama Kategori</span>
							{#if sortKey === 'nama'}
								{#if sortDir === 'asc'}
									<ArrowUp class="h-3.5 w-3.5 text-primary" />
								{:else}
									<ArrowDown class="h-3.5 w-3.5 text-primary" />
								{/if}
							{:else}
								<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
							{/if}
						</button>
					</TableHead>
					<TableHead>
						<button
							type="button"
							onclick={() => toggleSort('slug')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Slug</span>
							{#if sortKey === 'slug'}
								{#if sortDir === 'asc'}
									<ArrowUp class="h-3.5 w-3.5 text-primary" />
								{:else}
									<ArrowDown class="h-3.5 w-3.5 text-primary" />
								{/if}
							{:else}
								<ArrowUpDown class="h-3.5 w-3.5 opacity-40" />
							{/if}
						</button>
					</TableHead>
					<TableHead>Deskripsi</TableHead>
					<TableHead>
						<button
							type="button"
							onclick={() => toggleSort('cerita')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Cerita</span>
							{#if sortKey === 'cerita'}
								{#if sortDir === 'asc'}
									<ArrowUp class="h-3.5 w-3.5 text-primary" />
								{:else}
									<ArrowDown class="h-3.5 w-3.5 text-primary" />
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
				{#if filteredKategori.length === 0}
					<TableRow>
						<TableCell colspan={7} class="py-14 text-center">
							<div class="mx-auto flex max-w-xs flex-col items-center gap-2">
								<Tags class="h-7 w-7 text-muted-foreground/60" />
								<p class="text-sm font-medium text-foreground">
									Tidak ada kategori ditemukan
								</p>
							</div>
						</TableCell>
					</TableRow>
				{:else}
					{#each filteredKategori as item (item.id)}
						{@const count = getCeritaCount(item.id)}
						<TableRow class={selectedIds.includes(item.id) ? 'bg-primary/5' : ''}>
							<TableCell>
								<input
									type="checkbox"
									checked={selectedIds.includes(item.id)}
									onchange={() => toggleRow(item.id)}
									aria-label={`Pilih ${item.nama}`}
									class="h-4 w-4 rounded border-input accent-primary"
								/>
							</TableCell>
							<TableCell class="tabular-nums text-sm text-muted-foreground">
								{item.urutan}
							</TableCell>
							<TableCell class="font-medium text-foreground">
								{item.nama}
							</TableCell>
							<TableCell>
								<code class="rounded bg-secondary px-1.5 py-0.5 text-xs text-foreground">
									{item.slug}
								</code>
							</TableCell>
							<TableCell class="max-w-[260px] truncate text-sm text-muted-foreground">
								{item.deskripsi || '-'}
							</TableCell>
							<TableCell class="tabular-nums text-sm text-foreground">
								{count}
							</TableCell>
							<TableCell class="text-right">
								<div class="inline-flex items-center justify-end gap-1">
									<Button
										type="button"
										variant="ghost"
										size="icon"
										onclick={() => openEditModal(item)}
										title="Ubah kategori"
										aria-label={`Ubah ${item.nama}`}
									>
										<Pencil class="h-4 w-4" />
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon"
										onclick={() => openDeleteModal(item)}
										title="Hapus kategori"
										aria-label={`Hapus ${item.nama}`}
										class="text-destructive hover:bg-destructive/10 hover:text-destructive"
									>
										<Trash2 class="h-4 w-4" />
									</Button>
								</div>
							</TableCell>
						</TableRow>
					{/each}
				{/if}
			</TableBody>
		</Table>
	</Card>
</div>

<!-- Modal Tambah / Ubah Kategori -->
<Dialog bind:open={formModalOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>
				{formMode === 'create' ? 'Tambah Kategori' : 'Ubah Kategori'}
			</DialogTitle>
			<DialogDescription>
				Kelola master data kategori cerita rakyat Sumbawa.
			</DialogDescription>
		</DialogHeader>

		<form
			method="POST"
			action={formMode === 'create' ? '?/create' : '?/update'}
			use:enhance={({ cancel }) => {
				if (submittingForm || !validateClient()) {
					cancel();
					return;
				}
				submittingForm = true;
				return async ({ result, update }) => {
					submittingForm = false;
					await update();
					if (result.type === 'success') {
						const msg =
							(result.data as { message?: string } | undefined)?.message ??
							'Kategori berhasil disimpan.';
						toast.success(msg);
						formModalOpen = false;
					} else if (result.type === 'failure') {
						const msg =
							(result.data as { error?: string } | undefined)?.error ??
							'Gagal menyimpan kategori.';
						toast.error(msg);
					}
				};
			}}
			class="space-y-4"
		>
			{#if formMode === 'edit'}
				<input type="hidden" name="id" value={formId} />
			{/if}

			<div class="space-y-1.5">
				<Label for="kat-nama">Nama Kategori</Label>
				<Input
					id="kat-nama"
					name="nama"
					value={formNama}
					oninput={(e) => {
						formNama = (e.currentTarget as HTMLInputElement).value;
						if (!slugManuallyEdited) {
							formSlug = slugify(formNama);
						}
						if (clientErrors.nama) {
							const next = { ...clientErrors };
							delete next.nama;
							clientErrors = next;
						}
					}}
					placeholder="Contoh: Legenda Rakyat"
				/>
				{#if clientErrors.nama}
					<p class="text-xs text-destructive">{clientErrors.nama}</p>
				{/if}
			</div>

			<div class="grid grid-cols-3 gap-3">
				<div class="col-span-2 space-y-1.5">
					<Label for="kat-slug">Slug</Label>
					<Input
						id="kat-slug"
						name="slug"
						value={formSlug}
						oninput={(e) => {
							slugManuallyEdited = true;
							formSlug = (e.currentTarget as HTMLInputElement).value;
							if (clientErrors.slug) {
								const next = { ...clientErrors };
								delete next.slug;
								clientErrors = next;
							}
						}}
						placeholder="legenda-rakyat"
					/>
					{#if clientErrors.slug}
						<p class="text-xs text-destructive">{clientErrors.slug}</p>
					{/if}
				</div>

				<div class="space-y-1.5">
					<Label for="kat-urutan">Urutan</Label>
					<Input
						id="kat-urutan"
						name="urutan"
						type="number"
						min={0}
						bind:value={formUrutan}
						oninput={() => {
							if (clientErrors.urutan) {
								const next = { ...clientErrors };
								delete next.urutan;
								clientErrors = next;
							}
						}}
					/>
					{#if clientErrors.urutan}
						<p class="text-xs text-destructive">{clientErrors.urutan}</p>
					{/if}
				</div>
			</div>

			<div class="space-y-1.5">
				<Label for="kat-ikon">Kode Ikon (Opsional)</Label>
				<Input
					id="kat-ikon"
					name="ikon"
					bind:value={formIkon}
					placeholder="Contoh: auto_stories"
				/>
			</div>

			<div class="space-y-1.5">
				<Label for="kat-deskripsi">Deskripsi (Opsional)</Label>
				<Textarea
					id="kat-deskripsi"
					name="deskripsi"
					rows={3}
					bind:value={formDeskripsi}
					placeholder="Deskripsi singkat kategori..."
				/>
			</div>

			<DialogFooter>
				<Button
					type="button"
					variant="outline"
					onclick={() => (formModalOpen = false)}
					disabled={submittingForm}
				>
					Batal
				</Button>
				<Button type="submit" disabled={submittingForm}>
					{#if submittingForm}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Menyimpan...</span>
					{:else}
						<span>{formMode === 'create' ? 'Simpan' : 'Simpan Perubahan'}</span>
					{/if}
				</Button>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>

<!-- Modal Konfirmasi Hapus -->
<Dialog bind:open={deleteModalOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>Hapus Kategori</DialogTitle>
			<DialogDescription>
				Hapus kategori <strong class="text-foreground">{deleteTarget?.nama ?? ''}</strong>?
			</DialogDescription>
		</DialogHeader>
		<form
			method="POST"
			action="?/delete"
			use:enhance={({ cancel }) => {
				if (submittingDelete) {
					cancel();
					return;
				}
				submittingDelete = true;
				return async ({ result, update }) => {
					submittingDelete = false;
					await update();
					if (result.type === 'success') {
						const msg =
							(result.data as { message?: string } | undefined)?.message ??
							'Kategori berhasil dihapus.';
						toast.success(msg);
						if (deleteTarget) {
							selectedIds = selectedIds.filter((id) => id !== deleteTarget?.id);
						}
						deleteModalOpen = false;
						deleteTarget = null;
					} else if (result.type === 'failure') {
						const msg =
							(result.data as { error?: string } | undefined)?.error ??
							'Gagal menghapus kategori.';
						toast.error(msg);
					}
				};
			}}
		>
			<input type="hidden" name="id" value={deleteTarget?.id ?? ''} />
			<input type="hidden" name="nama" value={deleteTarget?.nama ?? ''} />
			<DialogFooter class="mt-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => (deleteModalOpen = false)}
					disabled={submittingDelete}
				>
					Batal
				</Button>
				<Button type="submit" variant="destructive" disabled={submittingDelete}>
					{#if submittingDelete}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Menghapus...</span>
					{:else}
						<span>Ya, Hapus</span>
					{/if}
				</Button>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>

<!-- Modal Bulk Delete -->
<Dialog bind:open={bulkDeleteModalOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>Hapus {selectedIds.length} Kategori</DialogTitle>
			<DialogDescription>
				Kategori yang masih digunakan oleh cerita tidak akan dapat dihapus.
			</DialogDescription>
		</DialogHeader>
		<form
			method="POST"
			action="?/bulkDelete"
			use:enhance={({ cancel }) => {
				if (submittingBulk) {
					cancel();
					return;
				}
				submittingBulk = true;
				return async ({ result, update }) => {
					submittingBulk = false;
					await update();
					if (result.type === 'success') {
						const msg =
							(result.data as { message?: string } | undefined)?.message ??
							'Kategori terpilih berhasil dihapus.';
						toast.success(msg);
						selectedIds = [];
						bulkDeleteModalOpen = false;
					} else if (result.type === 'failure') {
						const msg =
							(result.data as { error?: string } | undefined)?.error ??
							'Gagal menghapus kategori terpilih.';
						toast.error(msg);
					}
				};
			}}
		>
			<input type="hidden" name="ids" value={selectedIds.join(',')} />
			<DialogFooter class="mt-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => (bulkDeleteModalOpen = false)}
					disabled={submittingBulk}
				>
					Batal
				</Button>
				<Button type="submit" variant="destructive" disabled={submittingBulk}>
					{#if submittingBulk}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Menghapus...</span>
					{:else}
						<span>Ya, Hapus Semua</span>
					{/if}
				</Button>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>
