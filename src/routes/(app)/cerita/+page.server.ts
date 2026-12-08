import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { Cerita, Kategori } from '$lib/types/database';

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
	const gambar_cover = String(formData.get('gambar_cover') ?? '').trim();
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

export const load: PageServerLoad = async ({ locals }) => {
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

		return {
			action: 'update' as const,
			success: true,
			message: `Cerita "${values.judul}" berhasil diperbarui.`
		};
	},

	delete: async ({ request, locals }) => {
		const formData = await request.formData();
		const id = String(formData.get('id') ?? '').trim();
		const judul = String(formData.get('judul') ?? '').trim();

		if (!id) {
			return fail(400, {
				action: 'delete' as const,
				error: 'ID cerita yang akan dihapus tidak valid.'
			});
		}

		const { error } = await locals.supabase.from('cerita').delete().eq('id', id);

		if (error) {
			return fail(400, {
				action: 'delete' as const,
				error: `Gagal menghapus cerita: ${error.message}`
			});
		}

		return {
			action: 'delete' as const,
			success: true,
			message: judul ? `Cerita "${judul}" berhasil dihapus.` : 'Cerita berhasil dihapus.'
		};
	},

	bulkDelete: async ({ request, locals }) => {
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

		const { error } = await locals.supabase.from('cerita').delete().in('id', ids);

		if (error) {
			return fail(400, {
				action: 'bulkDelete' as const,
				error: `Gagal menghapus cerita terpilih: ${error.message}`
			});
		}

		return {
			action: 'bulkDelete' as const,
			success: true,
			message: `${ids.length} cerita berhasil dihapus.`
		};
	}
};
