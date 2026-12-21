<script lang="ts">
	import { applyAction, deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';
	import ExcelJS from 'exceljs';
	import * as XLSX from 'xlsx';
	import {
		ArrowDown,
		ArrowUp,
		ArrowUpDown,
		BookOpen,
		ChevronLeft,
		ChevronRight,
		Download,
		FileSpreadsheet,
		ImagePlus,
		Link,
		Loader2,
		Pencil,
		Plus,
		RefreshCw,
		Search,
		Trash2,
		Upload,
		X
	} from 'lucide-svelte';
	import {
		buildCoverObjectPath,
		compressCoverImage,
		COVER_STORAGE_BUCKET,
		extractStoragePathFromPublicUrl,
		formatFileSize,
		normalizeCoverImageUrl,
		validateCoverImageFile,
		type CompressedCoverImage
	} from '$lib/cover-image';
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
	import type { Cerita, Kategori } from '$lib/types/database';

	let { data, form } = $props();

	const ceritaList = $derived((data.ceritaList ?? []) as Cerita[]);
	const kategoriList = $derived((data.kategoriList ?? []) as Kategori[]);

	// Filter, sort & pagination state
	let searchQuery = $state('');
	let selectedKategoriId = $state<string>('all');
	let selectedStatus = $state<'all' | 'published' | 'draft'>('all');
	type SortKey = 'judul' | 'kategori' | 'dibaca' | 'status' | 'tanggal';
	let sortKey = $state<SortKey>('tanggal');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let currentPage = $state(1);
	const pageSize = 10;

	// Row selection
	let selectedIds = $state<string[]>([]);
	let bulkDeleteModalOpen = $state(false);
	let submittingBulk = $state(false);

	// Form modal state (Tambah / Ubah)
	let formModalOpen = $state(false);
	let formMode = $state<'create' | 'edit'>('create');
	let slugManuallyEdited = $state(false);
	let submittingForm = $state(false);

	let formId = $state('');
	let formJudul = $state('');
	let formSlug = $state('');
	let formKategoriId = $state('');
	let formSinopsis = $state('');
	let formIsiCerita = $state('');
	let formGambarCover = $state('');
	let formBadgeLabel = $state('');
	let formEstimasiBaca = $state<number>(5);
	let formIsPublished = $state(true);
	let formTokoh = $state<string[]>([]);
	let tokohInput = $state('');

	// Client-side & submission validation errors
	let clientErrors = $state<Record<string, string>>({});
	let serverFieldErrors = $state<Record<string, string>>({});

	// Delete confirmation modal state
	let deleteModalOpen = $state(false);
	let deleteTarget = $state<Cerita | null>(null);
	let submittingDelete = $state(false);

	// Track broken cover images
	let brokenImages = $state<Record<string, boolean>>({});

	// Cover image upload & hybrid URL state
	let coverFileInputEl = $state<HTMLInputElement | null>(null);
	let useManualUrl = $state(false);
	let manualUrlInput = $state('');
	let driveConvertedNotice = $state(false);
	let isDraggingCover = $state(false);
	let compressingCover = $state(false);
	let uploadingCover = $state(false);
	let pendingCompressedCover = $state<CompressedCoverImage | null>(null);
	let localCoverPreviewUrl = $state('');
	let brokenPreview = $state(false);
	let unsavedUploadedPaths = $state<string[]>([]);

	const activeCoverPreview = $derived(
		localCoverPreviewUrl || normalizeCoverImageUrl(formGambarCover).url
	);
	const isFormBusy = $derived(submittingForm || uploadingCover || compressingCover);

	function revokeLocalPreview() {
		if (localCoverPreviewUrl) {
			URL.revokeObjectURL(localCoverPreviewUrl);
			localCoverPreviewUrl = '';
		}
	}

	async function cleanupUnsavedUploads() {
		if (unsavedUploadedPaths.length === 0 || !data.supabase) return;
		const paths = [...unsavedUploadedPaths];
		unsavedUploadedPaths = [];
		try {
			await data.supabase.storage.from(COVER_STORAGE_BUCKET).remove(paths);
		} catch {
			// Ignore cleanup failures when closing modal
		}
	}

	$effect(() => {
		if (!formModalOpen) {
			untrack(() => {
				revokeLocalPreview();
				pendingCompressedCover = null;
				void cleanupUnsavedUploads();
			});
		}
	});

	async function processSelectedCoverFile(file: File) {
		const validationError = validateCoverImageFile(file);
		if (validationError) {
			clientErrors = { ...clientErrors, gambar_cover: validationError };
			toast.error(validationError);
			return;
		}

		compressingCover = true;
		try {
			const compressed = await compressCoverImage(file);
			revokeLocalPreview();
			pendingCompressedCover = compressed;
			localCoverPreviewUrl = URL.createObjectURL(compressed.blob);
			brokenPreview = false;
			driveConvertedNotice = false;
			if (clientErrors.gambar_cover) {
				const next = { ...clientErrors };
				delete next.gambar_cover;
				clientErrors = next;
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Gagal memproses gambar.';
			clientErrors = { ...clientErrors, gambar_cover: msg };
			toast.error(msg);
		} finally {
			compressingCover = false;
		}
	}

	function handleCoverFileInputChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file) {
			void processSelectedCoverFile(file);
		}
	}

	function handleCoverDrop(e: DragEvent) {
		e.preventDefault();
		isDraggingCover = false;
		if (isFormBusy) return;
		const file = e.dataTransfer?.files?.[0];
		if (file) {
			void processSelectedCoverFile(file);
		}
	}

	function clearCoverImage() {
		revokeLocalPreview();
		pendingCompressedCover = null;
		formGambarCover = '';
		manualUrlInput = '';
		driveConvertedNotice = false;
		brokenPreview = false;
		if (clientErrors.gambar_cover) {
			const next = { ...clientErrors };
			delete next.gambar_cover;
			clientErrors = next;
		}
	}

	function handleManualUrlInput(e: Event) {
		const raw = (e.currentTarget as HTMLInputElement).value;
		manualUrlInput = raw;
		revokeLocalPreview();
		pendingCompressedCover = null;
		const normalized = normalizeCoverImageUrl(raw);
		formGambarCover = normalized.url;
		driveConvertedNotice = normalized.convertedFromDrive;
		brokenPreview = false;
		if (clientErrors.gambar_cover) {
			const next = { ...clientErrors };
			delete next.gambar_cover;
			clientErrors = next;
		}
	}

	function toggleManualUrlMode() {
		useManualUrl = !useManualUrl;
		if (useManualUrl && !manualUrlInput && formGambarCover) {
			manualUrlInput = formGambarCover;
		}
	}

	async function handleCeritaFormSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (isFormBusy) return;

		if (tokohInput.trim()) {
			commitTokohInput();
		}

		if (!validateClientForm()) {
			toast.error('Mohon periksa kolom yang wajib diisi.');
			return;
		}

		if (pendingCompressedCover) {
			if (!data.supabase) {
				toast.error('Klien Supabase tidak tersedia.');
				return;
			}

			uploadingCover = true;
			try {
				const objectPath = buildCoverObjectPath(
					formSlug || formJudul,
					pendingCompressedCover.extension
				);
				const { error: uploadError } = await data.supabase.storage
					.from(COVER_STORAGE_BUCKET)
					.upload(objectPath, pendingCompressedCover.blob, {
						contentType: pendingCompressedCover.contentType,
						cacheControl: '3600',
						upsert: false
					});

				if (uploadError) {
					toast.error(`Gagal mengunggah gambar sampul: ${uploadError.message}`);
					return;
				}

				const { data: publicUrlData } = data.supabase.storage
					.from(COVER_STORAGE_BUCKET)
					.getPublicUrl(objectPath);

				unsavedUploadedPaths = [...unsavedUploadedPaths, objectPath];
				formGambarCover = publicUrlData.publicUrl;
				manualUrlInput = publicUrlData.publicUrl;
				pendingCompressedCover = null;
				revokeLocalPreview();
			} catch (err) {
				const msg =
					err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah gambar.';
				toast.error(msg);
				return;
			} finally {
				uploadingCover = false;
			}
		}

		submittingForm = true;
		serverFieldErrors = {};
		try {
			const payload = new FormData();
			if (formMode === 'edit' && formId) {
				payload.set('id', formId);
			}
			payload.set('judul', formJudul);
			payload.set('slug', formSlug);
			payload.set('kategori_id', formKategoriId);
			payload.set('estimasi_baca', String(formEstimasiBaca));
			payload.set('badge_label', formBadgeLabel);
			payload.set('gambar_cover', formGambarCover);
			payload.set('tokoh', JSON.stringify(formTokoh));
			payload.set('sinopsis', formSinopsis);
			payload.set('isi_cerita', formIsiCerita);
			payload.set('is_published', formIsPublished ? 'true' : 'false');

			const actionUrl = formMode === 'create' ? '?/create' : '?/update';
			const response = await fetch(actionUrl, {
				method: 'POST',
				body: payload,
				headers: {
					'x-sveltekit-action': 'true'
				}
			});

			const result = deserialize(await response.text());
			await applyAction(result);

			if (result.type === 'success') {
				unsavedUploadedPaths = [];
				if (formId && brokenImages[formId]) {
					const nextBroken = { ...brokenImages };
					delete nextBroken[formId];
					brokenImages = nextBroken;
				}
				await invalidateAll();
				const msg =
					(result.data as { message?: string } | undefined)?.message ??
					'Cerita berhasil disimpan.';
				toast.success(msg);
				formModalOpen = false;
			} else if (result.type === 'failure') {
				const errData = result.data as
					| { error?: string; fieldErrors?: Record<string, string> }
					| undefined;
				serverFieldErrors = errData?.fieldErrors ?? {};
				toast.error(errData?.error ?? 'Gagal menyimpan cerita.');
			} else if (result.type === 'error') {
				toast.error('Terjadi kesalahan server saat menyimpan cerita.');
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : 'Gagal menghubungi server.';
			toast.error(msg);
		} finally {
			submittingForm = false;
		}
	}

	// Import Excel / CSV modal state
	type ImportCeritaRow = {
		judul: string;
		slug: string;
		kategori_slug: string;
		sinopsis: string;
		isi_cerita: string;
		badge_label: string;
		estimasi_baca: number;
		tokoh: string;
		gambar_cover: string;
		is_published: string;
	};
	let importModalOpen = $state(false);
	let importFileName = $state('');
	let importRows = $state<ImportCeritaRow[]>([]);
	let importInvalidCount = $state(0);
	let parsingImport = $state(false);
	let submittingImport = $state(false);

	function slugFormula(cellRef: string): string {
		return `IF(${cellRef}="","",LOWER(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(TRIM(${cellRef})," ","-"),",",""),".",""),"'","")))`;
	}

	function buildTemplateRows(): ImportCeritaRow[] {
		const sampleKategoriSlug = kategoriList[0]
			? slugify(kategoriList[0].nama)
			: 'legenda-rakyat';
		return [
			{
				judul: 'Contoh Legenda Sumbawa',
				slug: 'contoh-legenda-sumbawa',
				kategori_slug: sampleKategoriSlug,
				sinopsis: 'Ringkasan singkat cerita rakyat Sumbawa.',
				isi_cerita:
					'Paragraf pembuka cerita rakyat Sumbawa.\n\nParagraf lanjutan yang dipisahkan baris kosong.',
				badge_label: 'Legenda',
				estimasi_baca: 5,
				tokoh: 'Tokoh Satu, Tokoh Dua',
				gambar_cover: '',
				is_published: 'true'
			}
		];
	}

	async function downloadExcelTemplate() {
		const wb = new ExcelJS.Workbook();

		// Sheet 1: Template Cerita
		const wsTemplate = wb.addWorksheet('Template Cerita');
		wsTemplate.columns = [
			{ header: 'judul', key: 'judul', width: 28 },
			{ header: 'slug', key: 'slug', width: 28 },
			{ header: 'kategori_slug', key: 'kategori_slug', width: 22 },
			{ header: 'sinopsis', key: 'sinopsis', width: 38 },
			{ header: 'isi_cerita', key: 'isi_cerita', width: 48 },
			{ header: 'badge_label', key: 'badge_label', width: 16 },
			{ header: 'estimasi_baca', key: 'estimasi_baca', width: 14 },
			{ header: 'tokoh', key: 'tokoh', width: 28 },
			{ header: 'gambar_cover', key: 'gambar_cover', width: 28 },
			{ header: 'is_published', key: 'is_published', width: 14 }
		];
		wsTemplate.getRow(1).font = { bold: true };

		const sample = buildTemplateRows()[0];
		wsTemplate.addRow({
			judul: sample.judul,
			slug: { formula: slugFormula('A2'), result: sample.slug },
			kategori_slug: sample.kategori_slug,
			sinopsis: sample.sinopsis,
			isi_cerita: sample.isi_cerita,
			badge_label: sample.badge_label,
			estimasi_baca: sample.estimasi_baca,
			tokoh: sample.tokoh,
			gambar_cover: sample.gambar_cover,
			is_published: sample.is_published
		});

		// Sheet 2: Daftar Kategori (Urutan: nama_kategori -> kategori_slug otomatis)
		const wsKategori = wb.addWorksheet('Daftar Kategori');
		wsKategori.columns = [
			{ header: 'nama_kategori', key: 'nama_kategori', width: 28 },
			{ header: 'kategori_slug', key: 'kategori_slug', width: 28 }
		];
		wsKategori.getRow(1).font = { bold: true };

		const katItems =
			kategoriList.length > 0
				? kategoriList.map((k) => ({ nama: k.nama, slug: slugify(k.nama) }))
				: [{ nama: 'Legenda Rakyat', slug: 'legenda-rakyat' }];

		for (let i = 0; i < katItems.length; i++) {
			const rowNum = i + 2;
			wsKategori.addRow({
				nama_kategori: katItems[i].nama,
				kategori_slug: {
					formula: slugFormula(`A${rowNum}`),
					result: katItems[i].slug
				}
			});
		}
		for (let rowNum = katItems.length + 2; rowNum <= 50; rowNum++) {
			wsKategori.getCell(`B${rowNum}`).value = {
				formula: slugFormula(`A${rowNum}`)
			};
		}

		// Formula slug otomatis & Dropdown Data Validation pada Template Cerita (baris 2..100)
		for (let rowNum = 2; rowNum <= 100; rowNum++) {
			if (rowNum > 2) {
				wsTemplate.getCell(`B${rowNum}`).value = {
					formula: slugFormula(`A${rowNum}`)
				};
			}
			wsTemplate.getCell(`C${rowNum}`).dataValidation = {
				type: 'list',
				allowBlank: true,
				formulae: ["='Daftar Kategori'!$B$2:$B$50"],
				showErrorMessage: true,
				errorTitle: 'Kategori tidak valid',
				error: 'Pilih kategori_slug dari daftar dropdown.'
			};
			wsTemplate.getCell(`F${rowNum}`).dataValidation = {
				type: 'list',
				allowBlank: true,
				formulae: ['"Pahlawan,Legenda,Asal Usul,Moral & Adat"']
			};
			wsTemplate.getCell(`J${rowNum}`).dataValidation = {
				type: 'list',
				allowBlank: true,
				formulae: ['"true,false"']
			};
		}

		const buffer = await wb.xlsx.writeBuffer();
		const blob = new Blob([buffer], {
			type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
		});
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'template-import-cerita-sumbawa.xlsx';
		a.click();
		URL.revokeObjectURL(url);
		toast.success('Template Excel (.xlsx) dengan formula & dropdown berhasil diunduh.');
	}

	function downloadCsvTemplate() {
		const wsTemplate = XLSX.utils.json_to_sheet(buildTemplateRows());
		const csv = XLSX.utils.sheet_to_csv(wsTemplate);
		const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'template-import-cerita-sumbawa.csv';
		a.click();
		URL.revokeObjectURL(url);
		toast.success('Template CSV (.csv) berhasil diunduh.');
	}

	function openImportModal() {
		importFileName = '';
		importRows = [];
		importInvalidCount = 0;
		importModalOpen = true;
	}

	async function handleImportFileChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		parsingImport = true;
		importFileName = file.name;
		try {
			const buffer = await file.arrayBuffer();
			const workbook = XLSX.read(buffer, { type: 'array' });
			const firstSheetName = workbook.SheetNames[0];
			if (!firstSheetName) {
				toast.error('File tidak memiliki lembar data.');
				importRows = [];
				return;
			}
			const sheet = workbook.Sheets[firstSheetName];
			const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
				defval: ''
			});

			const valid: ImportCeritaRow[] = [];
			let invalidCount = 0;

			for (const raw of rawJson) {
				const judul = String(raw.judul ?? '').trim();
				const sinopsis = String(raw.sinopsis ?? '').trim();
				const isi_cerita = String(raw.isi_cerita ?? '').trim();
				if (!judul || !sinopsis || !isi_cerita) {
					invalidCount++;
					continue;
				}
				const est = Number.parseInt(String(raw.estimasi_baca ?? '5'), 10);
				valid.push({
					judul,
					slug: String(raw.slug ?? '').trim(),
					kategori_slug: String(
						raw.kategori_slug ?? raw.kategori_nama ?? raw.kategori ?? ''
					).trim(),
					sinopsis,
					isi_cerita,
					badge_label: String(raw.badge_label ?? '').trim(),
					estimasi_baca: Number.isNaN(est) || est < 1 ? 5 : est,
					tokoh: String(raw.tokoh ?? '').trim(),
					gambar_cover: String(raw.gambar_cover ?? '').trim(),
					is_published: String(raw.is_published ?? 'true').trim()
				});
			}

			importRows = valid;
			importInvalidCount = invalidCount;
			if (valid.length === 0) {
				toast.error('Tidak ada baris valid yang ditemukan (wajib ada judul, sinopsis, isi_cerita).');
			}
		} catch {
			toast.error('Gagal membaca file. Pastikan format .xlsx, .xls, atau .csv valid.');
			importRows = [];
		} finally {
			parsingImport = false;
			input.value = '';
		}
	}

	// Load error toast
	let shownLoadError = $state<string | null>(null);
	$effect(() => {
		if (data.loadError && untrack(() => shownLoadError) !== data.loadError) {
			shownLoadError = data.loadError;
			toast.error(data.loadError);
		}
	});

	// Statistics
	const totalCerita = $derived(ceritaList.length);
	const publishedCount = $derived(ceritaList.filter((c) => c.is_published).length);
	const draftCount = $derived(ceritaList.filter((c) => !c.is_published).length);
	const totalDibaca = $derived(
		ceritaList.reduce((sum, c) => sum + (Number(c.jumlah_dibaca) || 0), 0)
	);

	// Filtered & sorted list
	const filteredCerita = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		const filtered = ceritaList.filter((item) => {
			const matchesSearch =
				!q ||
				item.judul.toLowerCase().includes(q) ||
				item.slug.toLowerCase().includes(q) ||
				item.sinopsis.toLowerCase().includes(q) ||
				(item.tokoh ?? []).some((t) => t.toLowerCase().includes(q));
			const matchesKategori =
				selectedKategoriId === 'all' || item.kategori_id === selectedKategoriId;
			const matchesStatus =
				selectedStatus === 'all' ||
				(selectedStatus === 'published' && item.is_published) ||
				(selectedStatus === 'draft' && !item.is_published);
			return matchesSearch && matchesKategori && matchesStatus;
		});

		const dir = sortDir === 'asc' ? 1 : -1;
		return [...filtered].sort((a, b) => {
			if (sortKey === 'judul') return a.judul.localeCompare(b.judul, 'id') * dir;
			if (sortKey === 'kategori') {
				return (a.kategori?.nama ?? '').localeCompare(b.kategori?.nama ?? '', 'id') * dir;
			}
			if (sortKey === 'dibaca') {
				return ((a.jumlah_dibaca || 0) - (b.jumlah_dibaca || 0)) * dir;
			}
			if (sortKey === 'status') {
				return (Number(a.is_published) - Number(b.is_published)) * dir;
			}
			return a.created_at.localeCompare(b.created_at) * dir;
		});
	});

	const totalPages = $derived(Math.max(1, Math.ceil(filteredCerita.length / pageSize)));

	$effect(() => {
		if (currentPage > totalPages) {
			currentPage = totalPages;
		}
	});

	const paginatedCerita = $derived.by(() => {
		const start = (currentPage - 1) * pageSize;
		return filteredCerita.slice(start, start + pageSize);
	});

	const allPageSelected = $derived(
		paginatedCerita.length > 0 && paginatedCerita.every((c) => selectedIds.includes(c.id))
	);

	const showingFrom = $derived(filteredCerita.length === 0 ? 0 : (currentPage - 1) * pageSize + 1);
	const showingTo = $derived(Math.min(currentPage * pageSize, filteredCerita.length));

	const activeFieldErrors = $derived.by(() => {
		return { ...serverFieldErrors, ...clientErrors };
	});

	function toggleSort(key: SortKey) {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = key === 'tanggal' || key === 'dibaca' ? 'desc' : 'asc';
		}
		currentPage = 1;
	}

	function toggleSelectAll() {
		if (allPageSelected) {
			const pageIds = new Set(paginatedCerita.map((c) => c.id));
			selectedIds = selectedIds.filter((id) => !pageIds.has(id));
		} else {
			const merged = new Set(selectedIds);
			for (const c of paginatedCerita) {
				merged.add(c.id);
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

	function slugify(text: string): string {
		return text
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9\s-]/g, '')
			.replace(/\s+/g, '-')
			.replace(/-+/g, '-')
			.replace(/^-|-$/g, '');
	}

	function handleJudulInput(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		formJudul = target.value;
		if (formMode === 'create' && !slugManuallyEdited) {
			formSlug = slugify(formJudul);
		}
		if (clientErrors.judul) {
			const next = { ...clientErrors };
			delete next.judul;
			clientErrors = next;
		}
	}

	function handleSlugInput(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		formSlug = target.value;
		slugManuallyEdited = true;
		if (clientErrors.slug) {
			const next = { ...clientErrors };
			delete next.slug;
			clientErrors = next;
		}
	}

	function addTokohTags(raw: string) {
		const parts = raw
			.split(',')
			.map((p) => p.trim())
			.filter(Boolean);
		if (parts.length === 0) return;

		const existingKeys = new Set(formTokoh.map((t) => t.toLowerCase()));
		const next = [...formTokoh];
		for (const part of parts) {
			const key = part.toLowerCase();
			if (!existingKeys.has(key)) {
				existingKeys.add(key);
				next.push(part);
			}
		}
		formTokoh = next;
	}

	function commitTokohInput() {
		if (!tokohInput.trim()) {
			tokohInput = '';
			return;
		}
		addTokohTags(tokohInput);
		tokohInput = '';
	}

	function removeTokohTag(index: number) {
		formTokoh = formTokoh.filter((_, i) => i !== index);
	}

	function handleTokohInput(event: Event) {
		const val = (event.currentTarget as HTMLInputElement).value;
		if (val.includes(',')) {
			const segments = val.split(',');
			const remainder = segments.pop() ?? '';
			addTokohTags(segments.join(','));
			tokohInput = remainder;
		} else {
			tokohInput = val;
		}
	}

	function handleTokohKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' || event.key === ',') {
			event.preventDefault();
			commitTokohInput();
		} else if (event.key === 'Backspace' && !tokohInput && formTokoh.length > 0) {
			formTokoh = formTokoh.slice(0, -1);
		}
	}

	function openCreateModal() {
		formMode = 'create';
		slugManuallyEdited = false;
		formId = '';
		formJudul = '';
		formSlug = '';
		formKategoriId = kategoriList[0]?.id ?? '';
		formSinopsis = '';
		formIsiCerita = '';
		formGambarCover = '';
		manualUrlInput = '';
		useManualUrl = false;
		driveConvertedNotice = false;
		brokenPreview = false;
		pendingCompressedCover = null;
		revokeLocalPreview();
		unsavedUploadedPaths = [];
		formBadgeLabel = '';
		formEstimasiBaca = 5;
		formIsPublished = true;
		formTokoh = [];
		tokohInput = '';
		clientErrors = {};
		serverFieldErrors = {};
		formModalOpen = true;
	}

	function openEditModal(cerita: Cerita) {
		const rawCover = (cerita.gambar_cover ?? '').trim();
		const normalizedCover = normalizeCoverImageUrl(rawCover);

		formMode = 'edit';
		slugManuallyEdited = true;
		formId = cerita.id;
		formJudul = cerita.judul;
		formSlug = cerita.slug;
		formKategoriId = cerita.kategori_id;
		formSinopsis = cerita.sinopsis;
		formIsiCerita = cerita.isi_cerita;
		formGambarCover = normalizedCover.url;
		manualUrlInput = rawCover;
		useManualUrl = Boolean(
			normalizedCover.url && !extractStoragePathFromPublicUrl(normalizedCover.url)
		);
		driveConvertedNotice = normalizedCover.convertedFromDrive;
		brokenPreview = false;
		pendingCompressedCover = null;
		revokeLocalPreview();
		unsavedUploadedPaths = [];
		formBadgeLabel = cerita.badge_label ?? '';
		formEstimasiBaca = cerita.estimasi_baca || 5;
		formIsPublished = cerita.is_published;
		formTokoh = [...(cerita.tokoh ?? [])];
		tokohInput = '';
		clientErrors = {};
		serverFieldErrors = {};
		formModalOpen = true;
	}

	function openDeleteModal(cerita: Cerita) {
		deleteTarget = cerita;
		deleteModalOpen = true;
	}

	function validateClientForm(): boolean {
		const errors: Record<string, string> = {};
		if (!formJudul.trim()) {
			errors.judul = 'Judul cerita wajib diisi.';
		} else if (formJudul.trim().length < 3) {
			errors.judul = 'Judul cerita minimal 3 karakter.';
		}
		if (!slugify(formSlug || formJudul)) {
			errors.slug = 'Slug URL wajib diisi.';
		}
		if (!formKategoriId) {
			errors.kategori_id = 'Kategori cerita wajib dipilih.';
		}
		if (!formSinopsis.trim()) {
			errors.sinopsis = 'Sinopsis cerita wajib diisi.';
		}
		if (!formIsiCerita.trim()) {
			errors.isi_cerita = 'Isi naskah cerita wajib diisi.';
		}
		if (!formEstimasiBaca || Number(formEstimasiBaca) < 1) {
			errors.estimasi_baca = 'Estimasi waktu baca minimal 1 menit.';
		}
		if (
			formGambarCover.trim() &&
			!/^https?:\/\/.+/i.test(formGambarCover.trim()) &&
			!formGambarCover.trim().startsWith('/')
		) {
			errors.gambar_cover = 'URL gambar cover harus diawali http://, https://, atau /.';
		}

		clientErrors = errors;
		return Object.keys(errors).length === 0;
	}

	function formatDate(dateStr: string): string {
		if (!dateStr) return '-';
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

	function resetFilters() {
		searchQuery = '';
		selectedKategoriId = 'all';
		selectedStatus = 'all';
		currentPage = 1;
	}

	function exportCsv() {
		const headers = [
			'Judul',
			'Slug',
			'Kategori',
			'Status',
			'Estimasi Baca (Menit)',
			'Jumlah Dibaca',
			'Tanggal Dibuat'
		];
		const escapeCsv = (val: string | number) => {
			const str = String(val ?? '');
			return `"${str.replace(/"/g, '""')}"`;
		};
		const rows = filteredCerita.map((c) => [
			escapeCsv(c.judul),
			escapeCsv(c.slug),
			escapeCsv(c.kategori?.nama ?? '-'),
			escapeCsv(c.is_published ? 'Terbit' : 'Draft'),
			escapeCsv(c.estimasi_baca),
			escapeCsv(c.jumlah_dibaca),
			escapeCsv(formatDate(c.created_at))
		]);
		const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
		const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `data-cerita-sumbawa-${new Date().toISOString().slice(0, 10)}.csv`;
		a.click();
		URL.revokeObjectURL(url);
		toast.success('File CSV berhasil diunduh.');
	}
</script>

<svelte:head>
	<title>Cerita Rakyat — Admin</title>
</svelte:head>

<div class="mx-auto max-w-7xl space-y-5">
	<!-- Page Header -->
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<h1 class="text-2xl font-semibold tracking-tight text-foreground">Cerita Rakyat</h1>

		<div class="flex flex-wrap items-center gap-2">
			<Button type="button" variant="outline" size="sm" onclick={openImportModal}>
				<Upload class="h-4 w-4" />
				<span>Import Excel/CSV</span>
			</Button>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onclick={exportCsv}
				disabled={filteredCerita.length === 0}
			>
				<Download class="h-4 w-4" />
				<span>Ekspor CSV</span>
			</Button>
			<Button type="button" size="sm" onclick={openCreateModal}>
				<Plus class="h-4 w-4" />
				<span>Tambah Cerita</span>
			</Button>
		</div>
	</div>

	<!-- Ringkasan Statistik Ringkas -->
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Total Cerita</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">{totalCerita}</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Terbit</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">{publishedCount}</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Draft</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-amber-700">{draftCount}</p>
		</div>
		<div class="rounded-lg border border-border bg-card px-4 py-3">
			<p class="text-xs font-medium text-muted-foreground">Total Dibaca</p>
			<p class="mt-1 text-2xl font-semibold tabular-nums text-foreground">
				{totalDibaca.toLocaleString('id-ID')}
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
				<Input
					type="search"
					placeholder="Cari judul atau sinopsis..."
					value={searchQuery}
					oninput={(e) => {
						searchQuery = (e.currentTarget as HTMLInputElement).value;
						currentPage = 1;
					}}
					class="h-9 pl-9 text-sm"
					aria-label="Cari cerita"
				/>
			</div>

			<div class="w-full sm:w-48">
				<Select
					value={selectedKategoriId}
					onchange={(e) => {
						selectedKategoriId = (e.currentTarget as HTMLSelectElement).value;
						currentPage = 1;
					}}
					class="h-9 text-xs"
					aria-label="Filter kategori cerita"
				>
					<option value="all">Semua Kategori</option>
					{#each kategoriList as kat (kat.id)}
						<option value={kat.id}>{kat.nama}</option>
					{/each}
				</Select>
			</div>
		</div>

		<div class="w-full sm:w-40">
			<Select
				value={selectedStatus}
				onchange={(e) => {
					selectedStatus = (e.currentTarget as HTMLSelectElement).value as
						| 'all'
						| 'published'
						| 'draft';
					currentPage = 1;
				}}
				class="h-9 text-xs"
				aria-label="Filter status cerita"
			>
				<option value="all">Semua Status</option>
				<option value="published">Terbit</option>
				<option value="draft">Draft</option>
			</Select>
		</div>
	</div>

	<!-- Bulk Selection Bar -->
	{#if selectedIds.length > 0}
		<div
			class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/70 px-3.5 py-2 text-sm"
		>
			<span class="font-medium tabular-nums text-foreground">
				{selectedIds.length} cerita dipilih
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

	<!-- Tabel Daftar Cerita -->
	<Card class="overflow-hidden">
		<Table>
			<TableHeader>
				<TableRow class="bg-muted/40 hover:bg-muted/40">
					<TableHead class="w-10">
						<input
							type="checkbox"
							checked={allPageSelected}
							onchange={toggleSelectAll}
							class="h-4 w-4 rounded border-input accent-primary"
							aria-label="Pilih semua cerita di halaman ini"
						/>
					</TableHead>
					<TableHead class="w-[30%]">
						<button
							type="button"
							onclick={() => toggleSort('judul')}
							class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
						>
							<span>Judul</span>
							{#if sortKey === 'judul'}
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
							onclick={() => toggleSort('kategori')}
							class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
						>
							<span>Kategori</span>
							{#if sortKey === 'kategori'}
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
					<TableHead>Tokoh</TableHead>
					<TableHead>
						<button
							type="button"
							onclick={() => toggleSort('dibaca')}
							class="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
						>
							<span>Dibaca</span>
							{#if sortKey === 'dibaca'}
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
					<TableHead class="text-right">Aksi</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{#if paginatedCerita.length === 0}
					<TableRow>
						<TableCell colspan={8} class="py-12 text-center">
							<div class="mx-auto flex max-w-sm flex-col items-center gap-2">
								<p class="text-sm font-medium text-foreground">
									{ceritaList.length === 0
										? 'Belum ada data cerita'
										: 'Tidak ada cerita yang cocok'}
								</p>
								{#if ceritaList.length === 0}
									<Button type="button" size="sm" class="mt-1" onclick={openCreateModal}>
										<Plus class="h-4 w-4" />
										<span>Tambah Cerita</span>
									</Button>
								{:else}
									<Button type="button" variant="outline" size="sm" class="mt-1" onclick={resetFilters}>
										Reset Filter
									</Button>
								{/if}
							</div>
						</TableCell>
					</TableRow>
				{:else}
					{#each paginatedCerita as item (item.id)}
						<TableRow class={selectedIds.includes(item.id) ? 'bg-primary/5' : ''}>
							<TableCell>
								<input
									type="checkbox"
									checked={selectedIds.includes(item.id)}
									onchange={() => toggleSelectOne(item.id)}
									class="h-4 w-4 rounded border-input accent-primary"
									aria-label="Pilih {item.judul}"
								/>
							</TableCell>

							<TableCell>
								<div class="flex items-center gap-3">
									<div
										class="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary"
									>
										{#if item.gambar_cover && !brokenImages[item.id]}
											<img
												src={normalizeCoverImageUrl(item.gambar_cover).url}
												alt={item.judul}
												referrerpolicy="no-referrer"
												class="h-full w-full object-cover"
												onerror={() => {
													brokenImages = { ...brokenImages, [item.id]: true };
												}}
											/>
										{:else}
											<BookOpen class="h-4 w-4 text-muted-foreground" />
										{/if}
									</div>
									<span class="truncate font-medium text-foreground">{item.judul}</span>
								</div>
							</TableCell>

							<TableCell class="text-sm text-muted-foreground">
								{item.kategori?.nama ?? 'Umum'}
							</TableCell>

							<TableCell>
								{#if item.tokoh && item.tokoh.length > 0}
									<div
										class="flex max-w-[200px] flex-wrap items-center gap-1"
										title={item.tokoh.join(', ')}
									>
										{#each item.tokoh.slice(0, 2) as tokohNama (tokohNama)}
											<span
												class="inline-flex max-w-[105px] items-center truncate rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground"
											>
												{tokohNama}
											</span>
										{/each}
										{#if item.tokoh.length > 2}
											<span
												class="inline-flex items-center rounded-md border border-border bg-background px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
											>
												+{item.tokoh.length - 2}
											</span>
										{/if}
									</div>
								{:else}
									<span class="text-xs text-muted-foreground">-</span>
								{/if}
							</TableCell>

							<TableCell class="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
								{item.jumlah_dibaca}x · {item.estimasi_baca} mnt
							</TableCell>

							<TableCell>
								{#if item.is_published}
									<span class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
										<span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
										Terbit
									</span>
								{:else}
									<span class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
										<span class="h-1.5 w-1.5 rounded-full bg-slate-400"></span>
										Draft
									</span>
								{/if}
							</TableCell>

							<TableCell class="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
								{formatDate(item.created_at)}
							</TableCell>

							<TableCell class="text-right">
								<div class="inline-flex items-center justify-end gap-1">
									<Button
										type="button"
										variant="ghost"
										size="icon"
										class="h-8 w-8 text-muted-foreground hover:text-foreground"
										onclick={() => openEditModal(item)}
										aria-label="Ubah {item.judul}"
										title="Ubah"
									>
										<Pencil class="h-4 w-4" />
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon"
										class="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
										onclick={() => openDeleteModal(item)}
										aria-label="Hapus {item.judul}"
										title="Hapus"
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

		<!-- Pagination Footer -->
		{#if filteredCerita.length > 0}
			<div
				class="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row"
			>
				<p class="text-xs tabular-nums text-muted-foreground">
					Menampilkan {showingFrom}–{showingTo} dari {filteredCerita.length} cerita
				</p>

				<div class="flex items-center gap-1.5">
					<Button
						type="button"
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
							class={`h-8 min-w-[2rem] rounded-md px-2 text-xs font-medium tabular-nums transition-colors ${
								currentPage === pageNum
									? 'bg-primary text-primary-foreground'
									: 'border border-input bg-card text-foreground hover:bg-secondary'
							}`}
						>
							{pageNum}
						</button>
					{/each}

					<Button
						type="button"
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
		{/if}
	</Card>
</div>

<!-- Modal Tambah / Ubah Cerita -->
<Dialog bind:open={formModalOpen}>
	<DialogContent class="max-h-[90vh] max-w-2xl overflow-y-auto">
		<DialogHeader>
			<DialogTitle>
				{formMode === 'create' ? 'Tambah Cerita Rakyat' : 'Ubah Cerita'}
			</DialogTitle>
			<DialogDescription>
				{formMode === 'create'
					? 'Isi metadata dan naskah cerita untuk ditambahkan.'
					: 'Perbarui metadata atau naskah cerita yang dipilih.'}
			</DialogDescription>
		</DialogHeader>

		<form
			method="POST"
			action={formMode === 'create' ? '?/create' : '?/update'}
			onsubmit={handleCeritaFormSubmit}
			novalidate
			class="space-y-4"
		>
			{#if formMode === 'edit'}
				<input type="hidden" name="id" value={formId} />
			{/if}

			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div class="space-y-1.5 sm:col-span-2">
					<Label for="judul">Judul Cerita <span class="text-destructive">*</span></Label>
					<Input
						id="judul"
						name="judul"
						placeholder="Contoh: Putri Danau Tano"
						value={formJudul}
						oninput={handleJudulInput}
						disabled={submittingForm}
						required
					/>
					{#if activeFieldErrors.judul}
						<p class="text-xs text-destructive">{activeFieldErrors.judul}</p>
					{/if}
				</div>

				<div class="space-y-1.5">
					<Label for="slug">Slug URL <span class="text-destructive">*</span></Label>
					<Input
						id="slug"
						name="slug"
						placeholder="putri-danau-tano"
						value={formSlug}
						oninput={handleSlugInput}
						disabled={submittingForm}
						required
					/>
					{#if activeFieldErrors.slug}
						<p class="text-xs text-destructive">{activeFieldErrors.slug}</p>
					{/if}
				</div>

				<div class="space-y-1.5">
					<Label for="kategori_id">Kategori <span class="text-destructive">*</span></Label>
					<Select
						id="kategori_id"
						name="kategori_id"
						bind:value={formKategoriId}
						disabled={submittingForm}
						required
					>
						<option value="" disabled>Pilih kategori</option>
						{#each kategoriList as kat (kat.id)}
							<option value={kat.id}>{kat.nama}</option>
						{/each}
					</Select>
					{#if activeFieldErrors.kategori_id}
						<p class="text-xs text-destructive">{activeFieldErrors.kategori_id}</p>
					{/if}
				</div>

				<div class="space-y-1.5">
					<Label for="estimasi_baca">
						Estimasi Baca (Menit) <span class="text-destructive">*</span>
					</Label>
					<Input
						id="estimasi_baca"
						name="estimasi_baca"
						type="number"
						min="1"
						max="120"
						bind:value={formEstimasiBaca}
						disabled={submittingForm}
						required
					/>
					{#if activeFieldErrors.estimasi_baca}
						<p class="text-xs text-destructive">{activeFieldErrors.estimasi_baca}</p>
					{/if}
				</div>

				<div class="space-y-1.5">
					<Label for="badge_label">Label Sorotan (Opsional)</Label>
					<Input
						id="badge_label"
						name="badge_label"
						placeholder="Contoh: PILIHAN, POPULER"
						bind:value={formBadgeLabel}
						disabled={submittingForm}
					/>
				</div>

				<div class="space-y-2 sm:col-span-2">
					<div class="flex items-center justify-between gap-2">
						<Label for="cover_file_input">Gambar Sampul (Opsional)</Label>
						<button
							type="button"
							onclick={toggleManualUrlMode}
							disabled={isFormBusy}
							class="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
						>
							<Link class="h-3 w-3" />
							<span>{useManualUrl ? 'Sembunyikan input URL' : 'Atau gunakan URL'}</span>
						</button>
					</div>

					<input type="hidden" name="gambar_cover" value={formGambarCover} />
					<input
						bind:this={coverFileInputEl}
						id="cover_file_input"
						type="file"
						accept="image/jpeg,image/png,image/webp"
						onchange={handleCoverFileInputChange}
						disabled={isFormBusy}
						class="hidden"
					/>

					{#if activeCoverPreview}
						<div class="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3 sm:flex-row sm:items-center">
							<div class="relative h-24 w-36 shrink-0 overflow-hidden rounded-md border border-border bg-secondary">
								{#if !brokenPreview}
									{#key activeCoverPreview}
										<img
											src={activeCoverPreview}
											alt="Preview sampul cerita"
											referrerpolicy="no-referrer"
											class="h-full w-full object-cover"
											onerror={() => (brokenPreview = true)}
										/>
									{/key}
								{:else}
									<div class="flex h-full w-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
										<BookOpen class="h-5 w-5" />
										<span>Gagal muat</span>
									</div>
								{/if}
							</div>

							<div class="flex min-w-0 flex-1 flex-col gap-2">
								<div class="space-y-0.5">
									{#if pendingCompressedCover}
										<p class="text-xs font-medium text-primary">
											Siap diunggah ({pendingCompressedCover.extension.toUpperCase()} • {formatFileSize(pendingCompressedCover.compressedSize)})
										</p>
										<p class="text-[11px] text-muted-foreground">
											Dikompresi dari {formatFileSize(pendingCompressedCover.originalSize)} ({pendingCompressedCover.width}×{pendingCompressedCover.height}px)
										</p>
									{:else if extractStoragePathFromPublicUrl(formGambarCover)}
										<p class="text-xs font-medium text-foreground">Tersimpan di Supabase Storage</p>
										<p class="truncate text-[11px] text-muted-foreground">{formGambarCover}</p>
									{:else}
										<p class="text-xs font-medium text-foreground">Menggunakan URL Eksternal</p>
										<p class="truncate text-[11px] text-muted-foreground">{formGambarCover}</p>
									{/if}
								</div>

								<div class="flex flex-wrap items-center gap-2">
									<Button
										type="button"
										variant="outline"
										size="sm"
										onclick={() => coverFileInputEl?.click()}
										disabled={isFormBusy}
									>
										<RefreshCw class="h-3.5 w-3.5" />
										<span>Ganti Gambar</span>
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onclick={clearCoverImage}
										disabled={isFormBusy}
										class="text-destructive hover:bg-destructive/10 hover:text-destructive"
									>
										<Trash2 class="h-3.5 w-3.5" />
										<span>Hapus</span>
									</Button>
								</div>
							</div>
						</div>
					{:else}
						<div
							role="button"
							tabindex="0"
							onclick={() => !isFormBusy && coverFileInputEl?.click()}
							onkeydown={(e) => {
								if ((e.key === 'Enter' || e.key === ' ') && !isFormBusy) {
									e.preventDefault();
									coverFileInputEl?.click();
								}
							}}
							ondragover={(e) => {
								e.preventDefault();
								if (!isFormBusy) isDraggingCover = true;
							}}
							ondragleave={() => (isDraggingCover = false)}
							ondrop={handleCoverDrop}
							class={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
								isDraggingCover
									? 'border-primary bg-primary/5'
									: 'border-border bg-muted/20 hover:border-primary/60 hover:bg-muted/40'
							} ${isFormBusy ? 'pointer-events-none opacity-60' : ''}`}
						>
							{#if compressingCover}
								<Loader2 class="h-6 w-6 animate-spin text-primary" />
								<p class="text-xs font-medium text-foreground">Mengompresi gambar...</p>
							{:else}
								<div class="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
									<ImagePlus class="h-5 w-5" />
								</div>
								<div class="space-y-0.5">
									<p class="text-sm font-medium text-foreground">
										Klik untuk pilih atau seret gambar ke sini
									</p>
									<p class="text-xs text-muted-foreground">
										JPG, PNG, atau WebP (maks. 5 MB • otomatis dioptimasi ke WebP)
									</p>
								</div>
							{/if}
						</div>
					{/if}

					{#if useManualUrl}
						<div class="space-y-1.5 rounded-md border border-border bg-muted/20 p-3">
							<Label for="gambar_cover_manual" class="text-xs">
								URL Gambar Eksternal / Link Google Drive
							</Label>
							<Input
								id="gambar_cover_manual"
								type="text"
								placeholder="https://... atau tempel link share Google Drive"
								value={manualUrlInput}
								oninput={handleManualUrlInput}
								disabled={isFormBusy}
							/>
							{#if driveConvertedNotice}
								<p class="text-[11px] text-primary">
									Link Google Drive terdeteksi dan otomatis dikonversi ke direct image URL. Pastikan izin file di Drive diset ke "Anyone with the link".
								</p>
							{:else}
								<p class="text-[11px] text-muted-foreground">
									Mendukung URL langsung (http/https), path lokal (/images/...), atau link share Google Drive.
								</p>
							{/if}
						</div>
					{/if}

					{#if activeFieldErrors.gambar_cover}
						<p class="text-xs text-destructive">{activeFieldErrors.gambar_cover}</p>
					{/if}
				</div>

				<div class="space-y-2 sm:col-span-2">
					<Label for="tokoh_input">Tokoh Cerita (Opsional)</Label>
					<input type="hidden" name="tokoh" value={JSON.stringify(formTokoh)} />
					{#if formTokoh.length > 0}
						<div
							class="flex flex-wrap gap-1.5 rounded-md border border-border bg-muted/30 p-2"
							aria-label="Daftar tokoh cerita"
						>
							{#each formTokoh as tokohNama, idx (tokohNama)}
								<span
									class="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
								>
									<span>{tokohNama}</span>
									<button
										type="button"
										onclick={() => removeTokohTag(idx)}
										disabled={submittingForm}
										class="inline-flex h-4 w-4 items-center justify-center rounded-full text-primary/80 transition-colors hover:bg-primary/20 hover:text-primary"
										aria-label="Hapus tokoh {tokohNama}"
									>
										<X class="h-3 w-3" />
									</button>
								</span>
							{/each}
						</div>
					{/if}
					<div class="flex items-center gap-2">
						<Input
							id="tokoh_input"
							type="text"
							placeholder="Ketik nama tokoh, lalu tekan Enter atau koma..."
							value={tokohInput}
							oninput={handleTokohInput}
							onkeydown={handleTokohKeydown}
							disabled={submittingForm}
						/>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onclick={commitTokohInput}
							disabled={submittingForm || !tokohInput.trim()}
							class="shrink-0"
						>
							<Plus class="h-3.5 w-3.5" />
							<span>Tambah</span>
						</Button>
					</div>
					<p class="text-xs text-muted-foreground">
						Tekan Enter, ketik koma (,), atau klik Tambah untuk menambahkan beberapa tokoh.
					</p>
				</div>

				<div class="space-y-1.5 sm:col-span-2">
					<Label for="sinopsis">Sinopsis <span class="text-destructive">*</span></Label>
					<Textarea
						id="sinopsis"
						name="sinopsis"
						rows={3}
						placeholder="Ringkasan singkat alur cerita..."
						bind:value={formSinopsis}
						disabled={submittingForm}
						required
					/>
					{#if activeFieldErrors.sinopsis}
						<p class="text-xs text-destructive">{activeFieldErrors.sinopsis}</p>
					{/if}
				</div>

				<div class="space-y-1.5 sm:col-span-2">
					<Label for="isi_cerita">Isi Naskah <span class="text-destructive">*</span></Label>
					<Textarea
						id="isi_cerita"
						name="isi_cerita"
						rows={8}
						placeholder="Tulis naskah lengkap cerita di sini..."
						bind:value={formIsiCerita}
						disabled={submittingForm}
						required
					/>
					{#if activeFieldErrors.isi_cerita}
						<p class="text-xs text-destructive">{activeFieldErrors.isi_cerita}</p>
					{/if}
				</div>

				<div class="space-y-1.5 sm:col-span-2">
					<Label for="status_publikasi">Status</Label>
					<input type="hidden" name="is_published" value={formIsPublished ? 'true' : 'false'} />
					<Select
						id="status_publikasi"
						value={formIsPublished ? 'true' : 'false'}
						disabled={submittingForm}
						onchange={(e) => {
							formIsPublished = (e.currentTarget as HTMLSelectElement).value === 'true';
						}}
					>
						<option value="true">Terbit</option>
						<option value="false">Draft</option>
					</Select>
				</div>
			</div>

			<DialogFooter class="pt-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => (formModalOpen = false)}
					disabled={isFormBusy}
				>
					Batal
				</Button>
				<Button type="submit" disabled={isFormBusy}>
					{#if uploadingCover}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Mengunggah Sampul...</span>
					{:else if submittingForm}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Menyimpan...</span>
					{:else if formMode === 'create'}
						<span>Simpan Cerita</span>
					{:else}
						<span>Simpan Perubahan</span>
					{/if}
				</Button>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>

<!-- Dialog Konfirmasi Hapus -->
<Dialog bind:open={deleteModalOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>Hapus Cerita</DialogTitle>
			<DialogDescription>
				Hapus cerita <span class="font-semibold text-foreground">"{deleteTarget?.judul}"</span>?
				Tindakan ini tidak dapat dibatalkan.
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
							'Cerita berhasil dihapus.';
						toast.success(msg);
						if (deleteTarget) {
							selectedIds = selectedIds.filter((id) => id !== deleteTarget?.id);
						}
						deleteModalOpen = false;
						deleteTarget = null;
					} else if (result.type === 'failure') {
						const msg =
							(result.data as { error?: string } | undefined)?.error ??
							'Gagal menghapus cerita.';
						toast.error(msg);
					}
				};
			}}
		>
			<input type="hidden" name="id" value={deleteTarget?.id ?? ''} />
			<input type="hidden" name="judul" value={deleteTarget?.judul ?? ''} />

			<DialogFooter class="mt-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => {
						deleteModalOpen = false;
						deleteTarget = null;
					}}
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

<!-- Dialog Konfirmasi Hapus Massal -->
<Dialog bind:open={bulkDeleteModalOpen}>
	<DialogContent class="max-w-md">
		<DialogHeader>
			<DialogTitle>Hapus {selectedIds.length} Cerita</DialogTitle>
			<DialogDescription>
				Hapus {selectedIds.length} cerita yang dipilih secara permanen? Tindakan ini tidak dapat
				dibatalkan.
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
							'Cerita terpilih berhasil dihapus.';
						toast.success(msg);
						selectedIds = [];
						bulkDeleteModalOpen = false;
					} else if (result.type === 'failure') {
						const msg =
							(result.data as { error?: string } | undefined)?.error ??
							'Gagal menghapus cerita terpilih.';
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

<!-- Modal Import Cerita dari Excel / CSV -->
<Dialog bind:open={importModalOpen}>
	<DialogContent class="max-w-xl">
		<DialogHeader>
			<DialogTitle>Import Cerita dari Excel / CSV</DialogTitle>
			<DialogDescription>
				Unggah file <code>.xlsx</code>, <code>.xls</code>, atau <code>.csv</code> sesuai
				struktur tabel <code>cerita</code> di database.
			</DialogDescription>
		</DialogHeader>

		<div class="space-y-4">
			<!-- Download Template -->
			<div class="rounded-lg border border-border bg-muted/30 p-3.5">
				<div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
					<div class="text-xs text-muted-foreground">
						<p class="font-medium text-foreground">Unduh Template Import (Sesuai DB)</p>
					</div>
					<div class="flex shrink-0 items-center gap-2">
						<Button type="button" variant="outline" size="sm" onclick={downloadExcelTemplate}>
							<FileSpreadsheet class="h-3.5 w-3.5" />
							<span>Template .xlsx</span>
						</Button>
						<Button type="button" variant="outline" size="sm" onclick={downloadCsvTemplate}>
							<Download class="h-3.5 w-3.5" />
							<span>Template .csv</span>
						</Button>
					</div>
				</div>
			</div>

			<!-- File Upload -->
			<div class="space-y-1.5">
				<Label for="import-file">Pilih File Excel / CSV</Label>
				<Input
					id="import-file"
					type="file"
					accept=".xlsx,.xls,.csv"
					onchange={handleImportFileChange}
					disabled={parsingImport || submittingImport}
				/>
				{#if importFileName}
					<p class="text-xs text-muted-foreground">
						File dipilih: <span class="font-medium text-foreground">{importFileName}</span>
					</p>
				{/if}
			</div>

			<!-- Preview Summary -->
			{#if parsingImport}
				<div class="flex items-center gap-2 text-sm text-muted-foreground">
					<Loader2 class="h-4 w-4 animate-spin text-primary" />
					<span>Membaca file...</span>
				</div>
			{:else if importRows.length > 0 || importInvalidCount > 0}
				<div class="space-y-2 rounded-lg border border-border bg-card p-3 text-sm">
					<div class="flex flex-wrap items-center gap-3 text-xs tabular-nums">
						<span class="font-semibold text-emerald-700">
							{importRows.length} baris siap diimpor
						</span>
						{#if importInvalidCount > 0}
							<span class="font-medium text-amber-700">
								{importInvalidCount} baris dilewati (data wajib kosong)
							</span>
						{/if}
					</div>
					{#if importRows.length > 0}
						<div class="max-h-40 overflow-y-auto rounded border border-border">
							<table class="w-full text-left text-xs">
								<thead class="bg-muted/40 text-muted-foreground">
									<tr>
										<th class="px-2.5 py-1.5 font-medium">Judul</th>
										<th class="px-2.5 py-1.5 font-medium">Kategori</th>
										<th class="px-2.5 py-1.5 font-medium">Tokoh</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-border">
									{#each importRows.slice(0, 6) as row, idx (`${row.judul}-${idx}`)}
										<tr>
											<td class="max-w-[200px] truncate px-2.5 py-1.5 font-medium text-foreground">
												{row.judul}
											</td>
											<td class="px-2.5 py-1.5 text-muted-foreground">
												{row.kategori_slug || '-'}
											</td>
											<td class="max-w-[160px] truncate px-2.5 py-1.5 text-muted-foreground">
												{row.tokoh || '-'}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			{/if}
		</div>

		<form
			method="POST"
			action="?/importCerita"
			use:enhance={({ cancel }) => {
				if (submittingImport) {
					cancel();
					return;
				}
				submittingImport = true;
				return async ({ result, update }) => {
					submittingImport = false;
					await update();
					if (result.type === 'success') {
						const msg =
							(result.data as { message?: string } | undefined)?.message ??
							'Data cerita berhasil diimpor.';
						toast.success(msg);
						importModalOpen = false;
					} else if (result.type === 'failure') {
						const msg =
							(result.data as { error?: string } | undefined)?.error ??
							'Gagal mengimpor cerita.';
						toast.error(msg);
					}
				};
			}}
		>
			<input type="hidden" name="rows" value={JSON.stringify(importRows)} />
			<DialogFooter class="mt-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => (importModalOpen = false)}
					disabled={submittingImport}
				>
					Batal
				</Button>
				<Button
					type="submit"
					disabled={submittingImport || parsingImport || importRows.length === 0}
				>
					{#if submittingImport}
						<Loader2 class="h-4 w-4 animate-spin" />
						<span>Mengimpor...</span>
					{:else}
						<Upload class="h-4 w-4" />
						<span>Import {importRows.length} Cerita</span>
					{/if}
				</Button>
			</DialogFooter>
		</form>
	</DialogContent>
</Dialog>
