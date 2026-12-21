import { fail, redirect } from '@sveltejs/kit';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Actions, PageServerLoad } from './$types';
import type { Cerita, Database, Kategori } from '$lib/types/database';
import {
	COVER_STORAGE_BUCKET,
	extractStoragePathFromPublicUrl,
	normalizeCoverImageUrl
} from '$lib/cover-image';

function isAdmin(locals: App.Locals): boolean {
	return Boolean(locals.session && locals.user && locals.profile?.role === 'admin');
}

type CeritaFormValues = {
	id?: string;
	judul: string;
	slug: string;
	kategori_id: string;
	sinopsis: string;
	isi_cerita: string;
	gambar_cover: string;
	badge_label: string;
	estimasi_baca: number;
	is_published: boolean;
	tokoh: string[];
};

type FieldErrors = Partial<Record<keyof CeritaFormValues, string>>;

function normalizeTokohList(raw: unknown): string[] {
	let items: unknown[] = [];

	if (Array.isArray(raw)) {
		items = raw;
	} else if (typeof raw === 'string') {
		const trimmed = raw.trim();
		if (!trimmed) return [];
		try {
			const parsed: unknown = JSON.parse(trimmed);
			if (Array.isArray(parsed)) {
				items = parsed;
			} else {
				return [];
			}
		} catch {
			items = trimmed.split(',');
		}
	} else {
		return [];
	}

	const seen = new Set<string>();
	const result: string[] = [];

	for (const entry of items) {
		if (typeof entry !== 'string' && typeof entry !== 'number') continue;
		const cleaned = String(entry).trim();
		if (!cleaned) continue;
		const key = cleaned.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(cleaned);
	}

	return result;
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

function parseCeritaForm(formData: FormData): {
	values: CeritaFormValues;
	fieldErrors: FieldErrors;
} {
	const id = String(formData.get('id') ?? '').trim();
	const judul = String(formData.get('judul') ?? '').trim();
	const rawSlug = String(formData.get('slug') ?? '').trim();
	const slug = slugify(rawSlug || judul);
	const kategori_id = String(formData.get('kategori_id') ?? '').trim();
	const sinopsis = String(formData.get('sinopsis') ?? '').trim();
	const isi_cerita = String(formData.get('isi_cerita') ?? '').trim();
	const { url: gambar_cover } = normalizeCoverImageUrl(String(formData.get('gambar_cover') ?? ''));
	const badge_label = String(formData.get('badge_label') ?? '').trim();
	const estimasiRaw = String(formData.get('estimasi_baca') ?? '').trim();
	const estimasi_baca = Number.parseInt(estimasiRaw, 10);
	const is_published =
		formData.get('is_published') === 'true' || formData.get('is_published') === 'on';
	const tokoh = normalizeTokohList(formData.get('tokoh'));

	const fieldErrors: FieldErrors = {};

	if (!judul) {
		fieldErrors.judul = 'Judul cerita wajib diisi.';
	} else if (judul.length < 3) {
		fieldErrors.judul = 'Judul cerita minimal 3 karakter.';
	}

	if (!slug) {
		fieldErrors.slug = 'Slug URL wajib diisi.';
	}

	if (!kategori_id) {
		fieldErrors.kategori_id = 'Kategori cerita wajib dipilih.';
	}

	if (!sinopsis) {
		fieldErrors.sinopsis = 'Sinopsis cerita wajib diisi.';
	}

	if (!isi_cerita) {
		fieldErrors.isi_cerita = 'Isi naskah cerita wajib diisi.';
	}

	if (!estimasiRaw || Number.isNaN(estimasi_baca) || estimasi_baca < 1) {
		fieldErrors.estimasi_baca = 'Estimasi waktu baca minimal 1 menit.';
	}

	if (gambar_cover && !/^https?:\/\/.+/i.test(gambar_cover) && !gambar_cover.startsWith('/')) {
		fieldErrors.gambar_cover = 'URL gambar cover harus diawali http://, https://, atau /.';
	}

	return {
		values: {
			id: id || undefined,
			judul,
			slug,
			kategori_id,
			sinopsis,
			isi_cerita,
			gambar_cover,
			badge_label,
			estimasi_baca: Number.isNaN(estimasi_baca) ? 5 : estimasi_baca,
			is_published,
			tokoh
		},
		fieldErrors
	};
}

async function removeStorageCovers(
	supabase: SupabaseClient<Database>,
	urls: Array<string | null | undefined>
): Promise<void> {
	const paths = Array.from(
		new Set(
			urls
				.map((url) => extractStoragePathFromPublicUrl(url, COVER_STORAGE_BUCKET))
				.filter((path): path is string => Boolean(path))
		)
	);
	if (paths.length === 0) return;

	try {
		const { error } = await supabase.storage.from(COVER_STORAGE_BUCKET).remove(paths);
		if (error) {
			console.warn('[cerita] Gagal menghapus file cover lama di Storage:', error.message);
		}
	} catch (err) {
		console.warn('[cerita] Error saat cleanup file cover di Storage:', err);
	}
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!isAdmin(locals)) {
		redirect(303, '/login');
	}

	const [ceritaRes, kategoriRes] = await Promise.all([
		locals.supabase
			.from('cerita')
			.select('*, kategori:kategori_id(id, nama, slug, deskripsi, ikon, urutan, created_at)')
			.order('created_at', { ascending: false }),
		locals.supabase.from('kategori').select('*').order('urutan', { ascending: true })
	]);

	if (ceritaRes.error || kategoriRes.error) {
		return {
			ceritaList: [] as Cerita[],
			kategoriList: [] as Kategori[],
			loadError:
				ceritaRes.error?.message ||
				kategoriRes.error?.message ||
				'Gagal memuat data cerita dari database.'
		};
	}

	const ceritaList: Cerita[] = (ceritaRes.data ?? []).map((row) => ({
		...(row as Cerita),
		tokoh: normalizeTokohList((row as { tokoh?: unknown }).tokoh)
	}));

	return {
		ceritaList,
		kategoriList: (kategoriRes.data ?? []) as Kategori[],
		loadError: null as string | null
	};
};

export const actions: Actions = {
	create: async ({ request, locals }) => {
		if (!isAdmin(locals)) {
			return fail(401, {
				action: 'create' as const,
				error: 'Akses ditolak. Silakan login sebagai admin.'
			});
		}

		const formData = await request.formData();
		const { values, fieldErrors } = parseCeritaForm(formData);

		if (Object.keys(fieldErrors).length > 0) {
			return fail(400, {
				action: 'create' as const,
				error: 'Mohon lengkapi seluruh data cerita yang wajib diisi.',
				fieldErrors,
				values
			});
		}

		const { error } = await locals.supabase.from('cerita').insert({
			judul: values.judul,
			slug: values.slug,
			kategori_id: values.kategori_id,
			sinopsis: values.sinopsis,
			isi_cerita: values.isi_cerita,
			gambar_cover: values.gambar_cover || null,
			badge_label: values.badge_label || null,
			estimasi_baca: values.estimasi_baca,
			is_published: values.is_published,
			tokoh: values.tokoh
		});

		if (error) {
			const message =
				error.code === '23505'
					? 'Slug cerita sudah digunakan. Gunakan judul atau slug yang berbeda.'
					: `Gagal menyimpan cerita: ${error.message}`;

			return fail(400, {
				action: 'create' as const,
				error: message,
				fieldErrors: error.code === '23505' ? { slug: message } : {},
				values
			});
		}

		return {
			action: 'create' as const,
			success: true,
			message: `Cerita "${values.judul}" berhasil ditambahkan.`
		};
	},

	update: async ({ request, locals }) => {
		if (!isAdmin(locals)) {
			return fail(401, {
				action: 'update' as const,
				error: 'Akses ditolak. Silakan login sebagai admin.'
			});
		}

		const formData = await request.formData();
		const { values, fieldErrors } = parseCeritaForm(formData);

		if (!values.id) {
			return fail(400, {
				action: 'update' as const,
				error: 'ID cerita tidak ditemukan.',
				fieldErrors,
				values
			});
		}

		if (Object.keys(fieldErrors).length > 0) {
			return fail(400, {
				action: 'update' as const,
				error: 'Mohon lengkapi seluruh data cerita yang wajib diisi.',
				fieldErrors,
				values
			});
		}

		const { data: existingRow } = await locals.supabase
			.from('cerita')
			.select('gambar_cover')
			.eq('id', values.id)
			.maybeSingle();

		const { error } = await locals.supabase
			.from('cerita')
			.update({
				judul: values.judul,
				slug: values.slug,
				kategori_id: values.kategori_id,
				sinopsis: values.sinopsis,
				isi_cerita: values.isi_cerita,
				gambar_cover: values.gambar_cover || null,
				badge_label: values.badge_label || null,
				estimasi_baca: values.estimasi_baca,
				is_published: values.is_published,
				tokoh: values.tokoh,
				updated_at: new Date().toISOString()
			})
			.eq('id', values.id);

		if (error) {
			const message =
				error.code === '23505'
					? 'Slug cerita sudah digunakan oleh cerita lain.'
					: `Gagal memperbarui cerita: ${error.message}`;

			return fail(400, {
				action: 'update' as const,
				error: message,
				fieldErrors: error.code === '23505' ? { slug: message } : {},
				values
			});
		}

		const oldCover = existingRow?.gambar_cover ?? null;
		const newCover = values.gambar_cover || null;
		if (oldCover && oldCover !== newCover) {
			await removeStorageCovers(locals.supabase, [oldCover]);
		}

		return {
			action: 'update' as const,
			success: true,
			message: `Cerita "${values.judul}" berhasil diperbarui.`
		};
	},

	delete: async ({ request, locals }) => {
		if (!isAdmin(locals)) {
			return fail(401, {
				action: 'delete' as const,
				error: 'Akses ditolak. Silakan login sebagai admin.'
			});
		}

		const formData = await request.formData();
		const id = String(formData.get('id') ?? '').trim();
		const judul = String(formData.get('judul') ?? '').trim();

		if (!id) {
			return fail(400, {
				action: 'delete' as const,
				error: 'ID cerita yang akan dihapus tidak valid.'
			});
		}

		const { data: existingRow } = await locals.supabase
			.from('cerita')
			.select('gambar_cover')
			.eq('id', id)
			.maybeSingle();

		const { error } = await locals.supabase.from('cerita').delete().eq('id', id);

		if (error) {
			return fail(400, {
				action: 'delete' as const,
				error: `Gagal menghapus cerita: ${error.message}`
			});
		}

		await removeStorageCovers(locals.supabase, [existingRow?.gambar_cover]);

		return {
			action: 'delete' as const,
			success: true,
			message: judul ? `Cerita "${judul}" berhasil dihapus.` : 'Cerita berhasil dihapus.'
		};
	},

	bulkDelete: async ({ request, locals }) => {
		if (!isAdmin(locals)) {
			return fail(401, {
				action: 'bulkDelete' as const,
				error: 'Akses ditolak. Silakan login sebagai admin.'
			});
		}

		const formData = await request.formData();
		const rawIds = String(formData.get('ids') ?? '').trim();
		const ids = rawIds
			.split(',')
			.map((id) => id.trim())
			.filter(Boolean);

		if (ids.length === 0) {
			return fail(400, {
				action: 'bulkDelete' as const,
				error: 'Pilih minimal satu cerita untuk dihapus.'
			});
		}

		const { data: existingRows } = await locals.supabase
			.from('cerita')
			.select('gambar_cover')
			.in('id', ids);

		const { error } = await locals.supabase.from('cerita').delete().in('id', ids);

		if (error) {
			return fail(400, {
				action: 'bulkDelete' as const,
				error: `Gagal menghapus cerita terpilih: ${error.message}`
			});
		}

		await removeStorageCovers(
			locals.supabase,
			(existingRows ?? []).map((r) => r.gambar_cover)
		);

		return {
			action: 'bulkDelete' as const,
			success: true,
			message: `${ids.length} cerita berhasil dihapus.`
		};
	},

	importCerita: async ({ request, locals }) => {
		if (!isAdmin(locals)) {
			return fail(401, {
				action: 'importCerita' as const,
				error: 'Akses ditolak. Silakan login sebagai admin.'
			});
		}

		const formData = await request.formData();
		const rawRows = String(formData.get('rows') ?? '').trim();

		if (!rawRows) {
			return fail(400, {
				action: 'importCerita' as const,
				error: 'Data import kosong.'
			});
		}

		let parsedRows: unknown;
		try {
			parsedRows = JSON.parse(rawRows);
		} catch {
			return fail(400, {
				action: 'importCerita' as const,
				error: 'Format data import tidak valid.'
			});
		}

		if (!Array.isArray(parsedRows) || parsedRows.length === 0) {
			return fail(400, {
				action: 'importCerita' as const,
				error: 'Tidak ada baris cerita yang dapat diimpor.'
			});
		}

		const { data: katData, error: katError } = await locals.supabase
			.from('kategori')
			.select('id, slug, nama');

		if (katError) {
			return fail(400, {
				action: 'importCerita' as const,
				error: `Gagal memuat daftar kategori: ${katError.message}`
			});
		}

		const kategoriRows = (katData ?? []) as Pick<Kategori, 'id' | 'slug' | 'nama'>[];
		const kategoriBySlug = new Map<string, string>();
		const kategoriByNama = new Map<string, string>();
		const kategoriByNamaSlug = new Map<string, string>();
		for (const k of kategoriRows) {
			kategoriBySlug.set(k.slug.toLowerCase(), k.id);
			kategoriByNama.set(k.nama.toLowerCase(), k.id);
			kategoriByNamaSlug.set(slugify(k.nama), k.id);
		}

		const payload: Array<{
			judul: string;
			slug: string;
			kategori_id: string;
			sinopsis: string;
			isi_cerita: string;
			gambar_cover: string | null;
			badge_label: string | null;
			estimasi_baca: number;
			is_published: boolean;
			tokoh: string[];
			updated_at: string;
		}> = [];

		const skippedReasons: string[] = [];

		for (let i = 0; i < parsedRows.length; i++) {
			const row = parsedRows[i] as Record<string, unknown> | null;
			if (!row || typeof row !== 'object') continue;

			const judul = String(row.judul ?? '').trim();
			const sinopsis = String(row.sinopsis ?? '').trim();
			const isiCerita = String(row.isi_cerita ?? '').trim();
			const rawSlug = String(row.slug ?? '').trim();
			const slug = slugify(rawSlug || judul);

			const katKey = String(
				row.kategori_slug ?? row.kategori_nama ?? row.kategori ?? ''
			)
				.trim()
				.toLowerCase();
			const kategoriId =
				(row.kategori_id ? String(row.kategori_id).trim() : '') ||
				kategoriBySlug.get(katKey) ||
				kategoriByNama.get(katKey) ||
				kategoriByNamaSlug.get(katKey) ||
				kategoriRows[0]?.id ||
				'';

			if (!judul || !sinopsis || !isiCerita || !slug || !kategoriId) {
				skippedReasons.push(`Baris ${i + 1} (${judul || 'tanpa judul'})`);
				continue;
			}

			const estimasiParsed = Number.parseInt(String(row.estimasi_baca ?? '5'), 10);
			const estimasiBaca =
				Number.isNaN(estimasiParsed) || estimasiParsed < 1 ? 5 : estimasiParsed;

			const pubStr = String(row.is_published ?? 'true')
				.trim()
				.toLowerCase();
			const isPublished =
				pubStr !== 'false' && pubStr !== '0' && pubStr !== 'tidak' && pubStr !== 'draft';

			const normalizedCover = normalizeCoverImageUrl(String(row.gambar_cover ?? ''));
			const gambarCover = normalizedCover.url || null;
			const badgeLabel = String(row.badge_label ?? '').trim() || null;
			const tokoh = normalizeTokohList(row.tokoh);

			payload.push({
				judul,
				slug,
				kategori_id: kategoriId,
				sinopsis,
				isi_cerita: isiCerita,
				gambar_cover: gambarCover,
				badge_label: badgeLabel,
				estimasi_baca: estimasiBaca,
				is_published: isPublished,
				tokoh,
				updated_at: new Date().toISOString()
			});
		}

		if (payload.length === 0) {
			return fail(400, {
				action: 'importCerita' as const,
				error: 'Semua baris tidak lengkap (wajib ada judul, sinopsis, dan isi_cerita).'
			});
		}

		const { error } = await locals.supabase
			.from('cerita')
			.upsert(payload, { onConflict: 'slug' });

		if (error) {
			return fail(400, {
				action: 'importCerita' as const,
				error: `Gagal mengimpor cerita: ${error.message}`
			});
		}

		const skippedInfo =
			skippedReasons.length > 0 ? ` (${skippedReasons.length} baris dilewati)` : '';

		return {
			action: 'importCerita' as const,
			success: true,
			message: `${payload.length} cerita berhasil diimpor${skippedInfo}.`
		};
	}
};
