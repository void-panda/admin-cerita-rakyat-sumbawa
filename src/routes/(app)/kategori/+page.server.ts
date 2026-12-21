import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { Kategori } from '$lib/types/database';

function isAdmin(locals: App.Locals): boolean {
	return Boolean(locals.session && locals.user && locals.profile?.role === 'admin');
}

type KategoriFormValues = {
	id?: string;
	nama: string;
	slug: string;
	deskripsi: string;
	ikon: string;
	urutan: number;
};

type FieldErrors = Partial<Record<keyof KategoriFormValues, string>>;

function slugify(text: string): string {
	return text
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9\s-]/g, '')
		.replace(/\s+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
}

function parseKategoriForm(formData: FormData): {
	values: KategoriFormValues;
	fieldErrors: FieldErrors;
} {
	const id = String(formData.get('id') ?? '').trim();
	const nama = String(formData.get('nama') ?? '').trim();
	const rawSlug = String(formData.get('slug') ?? '').trim();
	const slug = slugify(rawSlug || nama);
	const deskripsi = String(formData.get('deskripsi') ?? '').trim();
	const ikon = String(formData.get('ikon') ?? '').trim();
	const urutanRaw = String(formData.get('urutan') ?? '0').trim();
	const urutan = Number.parseInt(urutanRaw, 10);

	const fieldErrors: FieldErrors = {};

	if (!nama) {
		fieldErrors.nama = 'Nama kategori wajib diisi.';
	} else if (nama.length < 2) {
		fieldErrors.nama = 'Nama kategori minimal 2 karakter.';
	}

	if (!slug) {
		fieldErrors.slug = 'Slug kategori wajib diisi.';
	}

	if (Number.isNaN(urutan) || urutan < 0) {
		fieldErrors.urutan = 'Urutan harus berupa angka 0 atau lebih.';
	}

	return {
		values: {
			id: id || undefined,
			nama,
			slug,
			deskripsi,
			ikon,
			urutan: Number.isNaN(urutan) ? 0 : urutan
		},
		fieldErrors
	};
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!isAdmin(locals)) {
		redirect(303, '/login');
	}

	const [kategoriRes, ceritaRes] = await Promise.all([
		locals.supabase
			.from('kategori')
			.select('id, nama, slug, deskripsi, ikon, urutan, created_at')
			.order('urutan', { ascending: true })
			.order('nama', { ascending: true }),
		locals.supabase.from('cerita').select('id, kategori_id')
	]);

	const kategoriList = (kategoriRes.data ?? []) as Kategori[];
	const ceritaCounts: Record<string, number> = {};
	for (const row of ceritaRes.data ?? []) {
		const katId = (row as { kategori_id?: string }).kategori_id;
		if (katId) {
			ceritaCounts[katId] = (ceritaCounts[katId] ?? 0) + 1;
		}
	}

	const loadError = kategoriRes.error
		? `Gagal memuat data kategori: ${kategoriRes.error.message}`
		: null;

	return {
		kategoriList,
		ceritaCounts,
		loadError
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
		const { values, fieldErrors } = parseKategoriForm(formData);

		if (Object.keys(fieldErrors).length > 0) {
			return fail(400, {
				action: 'create' as const,
				error: 'Mohon periksa kembali data kategori yang diisi.',
				fieldErrors,
				values
			});
		}

		const { error } = await locals.supabase.from('kategori').insert({
			nama: values.nama,
			slug: values.slug,
			deskripsi: values.deskripsi || null,
			ikon: values.ikon || null,
			urutan: values.urutan
		});

		if (error) {
			const message =
				error.code === '23505'
					? 'Nama atau slug kategori sudah terdaftar.'
					: `Gagal menambah kategori: ${error.message}`;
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
			message: `Kategori "${values.nama}" berhasil ditambahkan.`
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
		const { values, fieldErrors } = parseKategoriForm(formData);

		if (!values.id) {
			return fail(400, {
				action: 'update' as const,
				error: 'ID kategori tidak ditemukan.',
				fieldErrors,
				values
			});
		}

		if (Object.keys(fieldErrors).length > 0) {
			return fail(400, {
				action: 'update' as const,
				error: 'Mohon periksa kembali data kategori yang diisi.',
				fieldErrors,
				values
			});
		}

		const { error } = await locals.supabase
			.from('kategori')
			.update({
				nama: values.nama,
				slug: values.slug,
				deskripsi: values.deskripsi || null,
				ikon: values.ikon || null,
				urutan: values.urutan
			})
			.eq('id', values.id);

		if (error) {
			const message =
				error.code === '23505'
					? 'Nama atau slug kategori sudah digunakan.'
					: `Gagal memperbarui kategori: ${error.message}`;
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
			message: `Kategori "${values.nama}" berhasil diperbarui.`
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
		const nama = String(formData.get('nama') ?? '').trim();

		if (!id) {
			return fail(400, {
				action: 'delete' as const,
				error: 'ID kategori tidak valid.'
			});
		}

		const { error } = await locals.supabase.from('kategori').delete().eq('id', id);

		if (error) {
			const message =
				error.code === '23503'
					? `Kategori "${nama || 'ini'}" tidak dapat dihapus karena masih digunakan oleh cerita.`
					: `Gagal menghapus kategori: ${error.message}`;
			return fail(400, {
				action: 'delete' as const,
				error: message
			});
		}

		return {
			action: 'delete' as const,
			success: true,
			message: nama ? `Kategori "${nama}" berhasil dihapus.` : 'Kategori berhasil dihapus.'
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
				error: 'Pilih minimal satu kategori untuk dihapus.'
			});
		}

		const { error } = await locals.supabase.from('kategori').delete().in('id', ids);

		if (error) {
			const message =
				error.code === '23503'
					? 'Sebagian kategori terpilih tidak dapat dihapus karena masih digunakan oleh cerita.'
					: `Gagal menghapus kategori terpilih: ${error.message}`;
			return fail(400, {
				action: 'bulkDelete' as const,
				error: message
			});
		}

		return {
			action: 'bulkDelete' as const,
			success: true,
			message: `${ids.length} kategori berhasil dihapus.`
		};
	}
};
