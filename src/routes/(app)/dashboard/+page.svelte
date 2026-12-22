<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Chart, registerables } from 'chart.js';
	import {
		ArrowDown,
		ArrowUp,
		ArrowUpDown,
		BookOpen,
		Loader2,
		RefreshCw,
		Star,
		X
	} from 'lucide-svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Select } from '$lib/components/ui/select';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '$lib/components/ui/table';
	import type { PageData } from './$types';

	Chart.register(...registerables);

	let { data }: { data: PageData } = $props();

	// Interactive filters
	let dateRange = $state<'7d' | '30d' | 'all'>('30d');
	let selectedKategoriId = $state<string>('all');
	let trendMetric = $state<'all' | 'baca' | 'favorit' | 'ulasan'>('all');
	let topMetric = $state<'dibaca' | 'favorit'>('dibaca');
	let refreshing = $state(false);

	// Table sort
	type SortKey = 'judul' | 'dibaca' | 'favorit' | 'rating' | 'progres';
	let sortKey = $state<SortKey>('dibaca');
	let sortDir = $state<'asc' | 'desc'>('desc');

	// Canvas refs
	let trendCanvas = $state<HTMLCanvasElement | null>(null);
	let topStoriesCanvas = $state<HTMLCanvasElement | null>(null);
	let categoryCanvas = $state<HTMLCanvasElement | null>(null);
	let ratingCanvas = $state<HTMLCanvasElement | null>(null);

	let shownLoadError = $state<string | null>(null);
	$effect(() => {
		if (data.loadError && untrack(() => shownLoadError) !== data.loadError) {
			shownLoadError = data.loadError;
			toast.error(`Gagal memuat analitik: ${data.loadError}`);
		}
	});

	async function handleRefresh() {
		if (refreshing) return;
		refreshing = true;
		try {
			await invalidateAll();
			toast.success('Data analitik diperbarui.');
		} finally {
			refreshing = false;
		}
	}

	function toDayKey(isoStr: string): string {
		const d = new Date(isoStr);
		if (Number.isNaN(d.getTime())) return '';
		const y = d.getFullYear();
		const m = String(d.getMonth() + 1).padStart(2, '0');
		const day = String(d.getDate()).padStart(2, '0');
		return `${y}-${m}-${day}`;
	}

	function formatShortDay(dayKey: string): string {
		const [y, m, d] = dayKey.split('-').map(Number);
		const dt = new Date(y, (m || 1) - 1, d || 1);
		return new Intl.DateTimeFormat('id-ID', {
			day: '2-digit',
			month: 'short'
		}).format(dt);
	}

	// Filtered stories by category
	const filteredCerita = $derived.by(() => {
		if (selectedKategoriId === 'all') return data.ceritaList;
		return data.ceritaList.filter((c) => c.kategori_id === selectedKategoriId);
	});

	const filteredCeritaIds = $derived(new Set(filteredCerita.map((c) => c.id)));

	const rangeCutoffMs = $derived.by(() => {
		if (dateRange === 'all') return 0;
		const days = dateRange === '7d' ? 7 : 30;
		return Date.now() - days * 24 * 60 * 60 * 1000;
	});

	function inRange(isoStr: string): boolean {
		if (rangeCutoffMs === 0) return true;
		const ts = Date.parse(isoStr);
		return !Number.isNaN(ts) && ts >= rangeCutoffMs;
	}

	const filteredRiwayat = $derived(
		data.riwayatList.filter(
			(r) => filteredCeritaIds.has(r.cerita_id) && inRange(r.last_read_at)
		)
	);

	const filteredFavorit = $derived(
		data.favoritList.filter(
			(f) => filteredCeritaIds.has(f.cerita_id) && inRange(f.created_at)
		)
	);

	const filteredRating = $derived(
		data.ratingList.filter(
			(r) => filteredCeritaIds.has(r.cerita_id) && inRange(r.created_at)
		)
	);

	// KPI Metrics
	const totalDibaca = $derived(
		filteredCerita.reduce((sum, c) => sum + c.jumlah_dibaca, 0)
	);
	const publishedCount = $derived(
		filteredCerita.filter((c) => c.is_published).length
	);
	const activeUsersCount = $derived(
		data.profiles.filter((p) => p.status === 'aktif').length
	);
	const avgRating = $derived.by(() => {
		if (filteredRating.length === 0) return 0;
		const sum = filteredRating.reduce((acc, r) => acc + r.nilai, 0);
		return sum / filteredRating.length;
	});
	const pendingReviewsCount = $derived(
		filteredRating.filter((r) => r.status_moderasi === 'menunggu').length
	);

	// Per-story aggregated metrics for table & top chart
	const storyStats = $derived.by(() => {
		const favMap = new Map<string, number>();
		for (const f of filteredFavorit) {
			favMap.set(f.cerita_id, (favMap.get(f.cerita_id) ?? 0) + 1);
		}

		const ratMap = new Map<string, { sum: number; count: number }>();
		for (const r of filteredRating) {
			const prev = ratMap.get(r.cerita_id) ?? { sum: 0, count: 0 };
			ratMap.set(r.cerita_id, { sum: prev.sum + r.nilai, count: prev.count + 1 });
		}

		const progMap = new Map<string, { sum: number; count: number }>();
		for (const rw of filteredRiwayat) {
			const prev = progMap.get(rw.cerita_id) ?? { sum: 0, count: 0 };
			progMap.set(rw.cerita_id, {
				sum: prev.sum + rw.persen_baca,
				count: prev.count + 1
			});
		}

		return filteredCerita.map((c) => {
			const rat = ratMap.get(c.id);
			const prog = progMap.get(c.id);
			return {
				...c,
				favoritCount: favMap.get(c.id) ?? 0,
				ratingAvg: rat && rat.count > 0 ? rat.sum / rat.count : 0,
				ratingCount: rat?.count ?? 0,
				progresAvg: prog && prog.count > 0 ? Math.round(prog.sum / prog.count) : 0
			};
		});
	});

	const sortedStoryStats = $derived.by(() => {
		const dir = sortDir === 'asc' ? 1 : -1;
		return [...storyStats].sort((a, b) => {
			if (sortKey === 'judul') return a.judul.localeCompare(b.judul, 'id') * dir;
			if (sortKey === 'favorit') return (a.favoritCount - b.favoritCount) * dir;
			if (sortKey === 'rating') return (a.ratingAvg - b.ratingAvg) * dir;
			if (sortKey === 'progres') return (a.progresAvg - b.progresAvg) * dir;
			return (a.jumlah_dibaca - b.jumlah_dibaca) * dir;
		});
	});

	function toggleSort(key: SortKey) {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = key === 'judul' ? 'asc' : 'desc';
		}
	}

	// Category breakdown (always computed from all stories so user can click slices to filter)
	const categoryBreakdown = $derived.by(() => {
		const map = new Map<
			string,
			{ id: string; nama: string; ceritaCount: number; viewsCount: number }
		>();
		for (const kat of data.kategoriList) {
			map.set(kat.id, {
				id: kat.id,
				nama: kat.nama,
				ceritaCount: 0,
				viewsCount: 0
			});
		}
		for (const c of data.ceritaList) {
			const entry = map.get(c.kategori_id) ?? {
				id: c.kategori_id,
				nama: c.kategori_nama,
				ceritaCount: 0,
				viewsCount: 0
			};
			entry.ceritaCount += 1;
			entry.viewsCount += c.jumlah_dibaca;
			map.set(c.kategori_id, entry);
		}
		return Array.from(map.values()).filter((x) => x.ceritaCount > 0 || x.viewsCount > 0);
	});

	// Daily activity series
	const dailySeries = $derived.by(() => {
		const daysCount = dateRange === '7d' ? 7 : dateRange === '30d' ? 14 : 14;
		const bacaByDay = new Map<string, number>();
		const favByDay = new Map<string, number>();
		const ratByDay = new Map<string, number>();

		for (const rw of filteredRiwayat) {
			const k = toDayKey(rw.last_read_at);
			if (k) bacaByDay.set(k, (bacaByDay.get(k) ?? 0) + 1);
		}
		for (const f of filteredFavorit) {
			const k = toDayKey(f.created_at);
			if (k) favByDay.set(k, (favByDay.get(k) ?? 0) + 1);
		}
		for (const r of filteredRating) {
			const k = toDayKey(r.created_at);
			if (k) ratByDay.set(k, (ratByDay.get(k) ?? 0) + 1);
		}

		const keys: string[] = [];
		if (dateRange === 'all') {
			const allKeys = new Set([
				...bacaByDay.keys(),
				...favByDay.keys(),
				...ratByDay.keys()
			]);
			const sorted = Array.from(allKeys).sort();
			keys.push(...sorted.slice(-14));
		}

		if (keys.length === 0) {
			const now = new Date();
			for (let i = daysCount - 1; i >= 0; i--) {
				const d = new Date(now);
				d.setDate(now.getDate() - i);
				keys.push(toDayKey(d.toISOString()));
			}
		}

		return {
			labels: keys.map(formatShortDay),
			baca: keys.map((k) => bacaByDay.get(k) ?? 0),
			favorit: keys.map((k) => favByDay.get(k) ?? 0),
			ulasan: keys.map((k) => ratByDay.get(k) ?? 0)
		};
	});

	// Chart 1: Trend Activity Line Chart
	$effect(() => {
		const canvas = trendCanvas;
		if (!canvas) return;

		const series = dailySeries;
		const metric = trendMetric;

		const datasets = [];
		if (metric === 'all' || metric === 'baca') {
			datasets.push({
				label: 'Sesi Baca',
				data: series.baca,
				borderColor: '#D97706',
				backgroundColor: 'rgba(217, 119, 6, 0.12)',
				fill: true,
				tension: 0.3,
				borderWidth: 2,
				pointRadius: 3,
				pointHoverRadius: 5
			});
		}
		if (metric === 'all' || metric === 'favorit') {
			datasets.push({
				label: 'Favorit',
				data: series.favorit,
				borderColor: '#0F172A',
				backgroundColor: 'rgba(15, 23, 42, 0.08)',
				fill: metric === 'favorit',
				tension: 0.3,
				borderWidth: 2,
				pointRadius: 3,
				pointHoverRadius: 5
			});
		}
		if (metric === 'all' || metric === 'ulasan') {
			datasets.push({
				label: 'Ulasan',
				data: series.ulasan,
				borderColor: '#059669',
				backgroundColor: 'rgba(5, 150, 105, 0.10)',
				fill: metric === 'ulasan',
				tension: 0.3,
				borderWidth: 2,
				pointRadius: 3,
				pointHoverRadius: 5
			});
		}

		const chart = new Chart(canvas, {
			type: 'line',
			data: {
				labels: series.labels,
				datasets
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				interaction: { mode: 'index', intersect: false },
				plugins: {
					legend: {
						position: 'bottom',
						labels: { boxWidth: 10, usePointStyle: true, font: { size: 11 } }
					}
				},
				scales: {
					y: {
						beginAtZero: true,
						ticks: { precision: 0, font: { size: 11 } },
						grid: { color: 'rgba(15, 23, 42, 0.06)' }
					},
					x: {
						ticks: { font: { size: 11 }, maxRotation: 0 },
						grid: { display: false }
					}
				}
			}
		});

		return () => chart.destroy();
	});

	// Chart 2: Top Stories Horizontal Bar Chart
	$effect(() => {
		const canvas = topStoriesCanvas;
		if (!canvas) return;

		const metric = topMetric;
		const topItems = [...storyStats]
			.sort((a, b) =>
				metric === 'dibaca'
					? b.jumlah_dibaca - a.jumlah_dibaca
					: b.favoritCount - a.favoritCount
			)
			.slice(0, 7);

		const chart = new Chart(canvas, {
			type: 'bar',
			data: {
				labels: topItems.map((c) =>
					c.judul.length > 26 ? `${c.judul.slice(0, 24)}…` : c.judul
				),
				datasets: [
					{
						label: metric === 'dibaca' ? 'Jumlah Dibaca' : 'Jumlah Favorit',
						data: topItems.map((c) =>
							metric === 'dibaca' ? c.jumlah_dibaca : c.favoritCount
						),
						backgroundColor: metric === 'dibaca' ? '#D97706' : '#0F172A',
						borderRadius: 4,
						barThickness: 18
					}
				]
			},
			options: {
				indexAxis: 'y',
				responsive: true,
				maintainAspectRatio: false,
				plugins: {
					legend: { display: false },
					tooltip: {
						callbacks: {
							title: (items) => {
								const idx = items[0]?.dataIndex ?? 0;
								return topItems[idx]?.judul ?? '';
							}
						}
					}
				},
				scales: {
					x: {
						beginAtZero: true,
						ticks: { precision: 0, font: { size: 11 } },
						grid: { color: 'rgba(15, 23, 42, 0.06)' }
					},
					y: {
						ticks: { font: { size: 11 } },
						grid: { display: false }
					}
				}
			}
		});

		return () => chart.destroy();
	});

	// Chart 3: Category Distribution Doughnut (Interactive click-to-filter)
	$effect(() => {
		const canvas = categoryCanvas;
		if (!canvas) return;

		const cats = categoryBreakdown;
		const palette = ['#D97706', '#0F172A', '#059669', '#B45309', '#475569', '#64748B'];

		const chart = new Chart(canvas, {
			type: 'doughnut',
			data: {
				labels: cats.map((c) => c.nama),
				datasets: [
					{
						label: 'Jumlah Cerita',
						data: cats.map((c) => c.ceritaCount),
						backgroundColor: cats.map((c, idx) =>
							selectedKategoriId === 'all' || selectedKategoriId === c.id
								? palette[idx % palette.length]
								: 'rgba(148, 163, 184, 0.35)'
						),
						borderWidth: 2,
						borderColor: '#FFFFFF'
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				cutout: '62%',
				onClick: (_event, elements) => {
					if (elements.length === 0) return;
					const idx = elements[0].index;
					const clicked = cats[idx];
					if (!clicked) return;
					selectedKategoriId =
						selectedKategoriId === clicked.id ? 'all' : clicked.id;
				},
				plugins: {
					legend: {
						position: 'right',
						labels: { boxWidth: 10, usePointStyle: true, font: { size: 11 } }
					},
					tooltip: {
						callbacks: {
							afterLabel: (ctx) => {
								const c = cats[ctx.dataIndex];
								return c ? `Total dibaca: ${c.viewsCount}x (klik untuk filter)` : '';
							}
						}
					}
				}
			}
		});

		return () => chart.destroy();
	});

	// Chart 4: Rating & Moderation Breakdown Stacked Bar
	$effect(() => {
		const canvas = ratingCanvas;
		if (!canvas) return;

		const stars = [1, 2, 3, 4, 5];
		const tayang = [0, 0, 0, 0, 0];
		const menunggu = [0, 0, 0, 0, 0];
		const ditolak = [0, 0, 0, 0, 0];

		for (const r of filteredRating) {
			const idx = Math.min(5, Math.max(1, r.nilai)) - 1;
			if (r.status_moderasi === 'tayang') tayang[idx] += 1;
			else if (r.status_moderasi === 'ditolak') ditolak[idx] += 1;
			else menunggu[idx] += 1;
		}

		const chart = new Chart(canvas, {
			type: 'bar',
			data: {
				labels: stars.map((s) => `${s} ★`),
				datasets: [
					{
						label: 'Tayang',
						data: tayang,
						backgroundColor: '#059669',
						borderRadius: 3
					},
					{
						label: 'Menunggu',
						data: menunggu,
						backgroundColor: '#D97706',
						borderRadius: 3
					},
					{
						label: 'Ditolak',
						data: ditolak,
						backgroundColor: '#DC2626',
						borderRadius: 3
					}
				]
			},
			options: {
				responsive: true,
				maintainAspectRatio: false,
				plugins: {
					legend: {
						position: 'bottom',
						labels: { boxWidth: 10, usePointStyle: true, font: { size: 11 } }
					}
				},
				scales: {
					x: {
						stacked: true,
						ticks: { font: { size: 11 } },
						grid: { display: false }
					},
					y: {
						stacked: true,
						beginAtZero: true,
						ticks: { precision: 0, font: { size: 11 } },
						grid: { color: 'rgba(15, 23, 42, 0.06)' }
					}
				}
			}
		});

		return () => chart.destroy();
	});

	const activeKategoriName = $derived.by(() => {
		if (selectedKategoriId === 'all') return null;
		return data.kategoriList.find((k) => k.id === selectedKategoriId)?.nama ?? null;
	});
</script>

<svelte:head>
	<title>Analitik — Admin Cerita Rakyat Sumbawa</title>
</svelte:head>

<div class="mx-auto max-w-7xl space-y-5">
	<!-- Page Header + Interactive Filter Controls -->
	<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight text-foreground">Dashbor Ringkasan</h1>
			<p class="mt-0.5 text-xs text-muted-foreground">
				Ringkasan pembacaan, favorit, sebaran kategori, dan moderasi ulasan.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<div class="w-40">
				<Select bind:value={dateRange} class="h-9 text-xs" aria-label="Rentang waktu">
					<option value="7d">7 Hari Terakhir</option>
					<option value="30d">30 Hari Terakhir</option>
					<option value="all">Semua Waktu</option>
				</Select>
			</div>

			<div class="w-44">
				<Select
					bind:value={selectedKategoriId}
					class="h-9 text-xs"
					aria-label="Filter kategori"
				>
					<option value="all">Semua Kategori</option>
					{#each data.kategoriList as kat (kat.id)}
						<option value={kat.id}>{kat.nama}</option>
					{/each}
				</Select>
			</div>

			{#if activeKategoriName}
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => (selectedKategoriId = 'all')}
				>
					<X class="h-3.5 w-3.5" />
					<span>{activeKategoriName}</span>
				</Button>
			{/if}

			<Button
				type="button"
				variant="outline"
				size="sm"
				onclick={handleRefresh}
				disabled={refreshing}
			>
				{#if refreshing}
					<Loader2 class="h-3.5 w-3.5 animate-spin" />
				{:else}
					<RefreshCw class="h-3.5 w-3.5" />
				{/if}
				<span>Segarkan</span>
			</Button>
		</div>
	</div>

	<!-- Compact 4-Column KPI Strip -->
	<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Total Pembacaan</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">
				{totalDibaca.toLocaleString('id-ID')}
			</p>
			<p class="mt-0.5 text-[11px] text-muted-foreground">
				{filteredRiwayat.length} sesi baca tercatat
			</p>
		</div>

		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Cerita Terbit</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">
				{publishedCount}
				<span class="text-sm font-normal text-muted-foreground">/ {filteredCerita.length}</span>
			</p>
			<p class="mt-0.5 text-[11px] text-muted-foreground">
				{filteredFavorit.length} total penanda favorit
			</p>
		</div>

		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Pengguna Aktif</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">
				{activeUsersCount}
				<span class="text-sm font-normal text-muted-foreground">/ {data.profiles.length}</span>
			</p>
			<p class="mt-0.5 text-[11px] text-muted-foreground">Pembaca & pengelola terdaftar</p>
		</div>

		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Rata-Rata Rating</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-amber-700">
				{avgRating > 0 ? avgRating.toFixed(1) : '0.0'}
				<span class="text-sm font-normal text-muted-foreground">/ 5.0</span>
			</p>
			<p class="mt-0.5 text-[11px] text-muted-foreground">
				{#if pendingReviewsCount > 0}
					<a href="/ulasan" class="font-medium text-primary hover:underline">
						{pendingReviewsCount} ulasan menunggu moderasi
					</a>
				{:else}
					{filteredRating.length} total ulasan masuk
				{/if}
			</p>
		</div>
	</div>

	<!-- Interactive Charts Grid (2x2) -->
	<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
		<!-- Chart 1: Daily Trend -->
		<Card>
			<CardHeader class="flex flex-row items-center justify-between space-y-0 pb-2">
				<CardTitle class="text-sm font-semibold">Tren Aktivitas Harian</CardTitle>
				<div class="w-32">
					<Select bind:value={trendMetric} class="h-8 text-xs" aria-label="Metrik tren">
						<option value="all">Semua</option>
						<option value="baca">Sesi Baca</option>
						<option value="favorit">Favorit</option>
						<option value="ulasan">Ulasan</option>
					</Select>
				</div>
			</CardHeader>
			<CardContent>
				<div class="h-64 w-full">
					<canvas bind:this={trendCanvas}></canvas>
				</div>
			</CardContent>
		</Card>

		<!-- Chart 2: Top Stories -->
		<Card>
			<CardHeader class="flex flex-row items-center justify-between space-y-0 pb-2">
				<CardTitle class="text-sm font-semibold">Cerita Terpopuler</CardTitle>
				<div class="w-32">
					<Select bind:value={topMetric} class="h-8 text-xs" aria-label="Metrik cerita">
						<option value="dibaca">Dibaca</option>
						<option value="favorit">Favorit</option>
					</Select>
				</div>
			</CardHeader>
			<CardContent>
				{#if storyStats.length === 0}
					<div class="flex h-64 flex-col items-center justify-center gap-1.5 text-center">
						<BookOpen class="h-6 w-6 text-muted-foreground/60" />
						<p class="text-xs text-muted-foreground">Belum ada data cerita pada filter ini.</p>
					</div>
				{:else}
					<div class="h-64 w-full">
						<canvas bind:this={topStoriesCanvas}></canvas>
					</div>
				{/if}
			</CardContent>
		</Card>

		<!-- Chart 3: Category Distribution (Click-to-filter) -->
		<Card>
			<CardHeader class="flex flex-row items-center justify-between space-y-0 pb-2">
				<div>
					<CardTitle class="text-sm font-semibold">Distribusi per Kategori</CardTitle>
					<p class="text-[11px] text-muted-foreground">
						Klik segmen diagram untuk memfilter dashboard
					</p>
				</div>
			</CardHeader>
			<CardContent>
				{#if categoryBreakdown.length === 0}
					<div class="flex h-64 items-center justify-center text-xs text-muted-foreground">
						Belum ada data kategori.
					</div>
				{:else}
					<div class="h-64 w-full">
						<canvas bind:this={categoryCanvas}></canvas>
					</div>
				{/if}
			</CardContent>
		</Card>

		<!-- Chart 4: Rating & Moderation Breakdown -->
		<Card>
			<CardHeader class="flex flex-row items-center justify-between space-y-0 pb-2">
				<div>
					<CardTitle class="text-sm font-semibold">Sebaran Rating & Moderasi</CardTitle>
					<p class="text-[11px] text-muted-foreground">
						Distribusi bintang 1–5 berdasarkan status tayang
					</p>
				</div>
			</CardHeader>
			<CardContent>
				<div class="h-64 w-full">
					<canvas bind:this={ratingCanvas}></canvas>
				</div>
			</CardContent>
		</Card>
	</div>

	<!-- Performance Summary Table -->
	<Card class="overflow-hidden">
		<div class="flex items-center justify-between border-b border-border px-4 py-3">
			<h2 class="text-sm font-semibold text-foreground">Performa Cerita</h2>
			<a href="/cerita" class="text-xs font-medium text-primary hover:underline">
				Kelola Cerita →
			</a>
		</div>
		<Table>
			<TableHeader>
				<TableRow class="bg-muted/40 hover:bg-muted/40">
					<TableHead>
						<button
							type="button"
							onclick={() => toggleSort('judul')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Judul Cerita</span>
							{#if sortKey === 'judul'}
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
					<TableHead>Kategori</TableHead>
					<TableHead>
						<button
							type="button"
							onclick={() => toggleSort('dibaca')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Dibaca</span>
							{#if sortKey === 'dibaca'}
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
							onclick={() => toggleSort('favorit')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Favorit</span>
							{#if sortKey === 'favorit'}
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
							onclick={() => toggleSort('rating')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Rating</span>
							{#if sortKey === 'rating'}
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
							onclick={() => toggleSort('progres')}
							class="inline-flex items-center gap-1 hover:text-foreground"
						>
							<span>Rata-Rata Progres</span>
							{#if sortKey === 'progres'}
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
					<TableHead>Status</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{#if sortedStoryStats.length === 0}
					<TableRow>
						<TableCell colspan={7} class="py-12 text-center text-sm text-muted-foreground">
							Tidak ada data cerita untuk filter yang dipilih.
						</TableCell>
					</TableRow>
				{:else}
					{#each sortedStoryStats as item (item.id)}
						<TableRow>
							<TableCell class="max-w-[260px] truncate font-medium text-foreground">
								{item.judul}
							</TableCell>
							<TableCell class="text-xs text-muted-foreground">
								{item.kategori_nama}
							</TableCell>
							<TableCell class="tabular-nums text-sm text-foreground">
								{item.jumlah_dibaca.toLocaleString('id-ID')}
							</TableCell>
							<TableCell class="tabular-nums text-sm text-foreground">
								{item.favoritCount}
							</TableCell>
							<TableCell class="tabular-nums text-sm text-foreground">
								{#if item.ratingCount > 0}
									<span class="inline-flex items-center gap-1">
										<Star class="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
										{item.ratingAvg.toFixed(1)}
										<span class="text-xs text-muted-foreground">({item.ratingCount})</span>
									</span>
								{:else}
									<span class="text-xs text-muted-foreground">-</span>
								{/if}
							</TableCell>
							<TableCell class="tabular-nums text-sm text-foreground">
								{item.progresAvg}%
							</TableCell>
							<TableCell>
								{#if item.is_published}
									<span class="text-xs font-medium text-emerald-700">Terbit</span>
								{:else}
									<span class="text-xs font-medium text-muted-foreground">Draft</span>
								{/if}
							</TableCell>
						</TableRow>
					{/each}
				{/if}
			</TableBody>
		</Table>
	</Card>
</div>
