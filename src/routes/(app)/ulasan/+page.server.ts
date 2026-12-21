import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { StatusModerasi } from '$lib/types/database';

export interface UlasanItem {
	id: string;
	user_id: string;
	cerita_id: string;
	nilai: number;
	komentar: string | null;
	status_moderasi: StatusModerasi;
	created_at: string;
	profile: {
		id: string;
		nama: string;
		email: string;
	} | null;
	cerita: {
		id: string;
		judul: string;
		slug: string;
		badge_label: string | null;
		kategori_nama: string | null;
	} | null;
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
		redirect(303, '/login');
	}

	let { data: rawRatings, error: ratingsError } = await locals.supabase
		.from('rating')
		.select(
			'id, user_id, cerita_id, nilai, komentar, status_moderasi, created_at, cerita:cerita(id, judul, slug, badge_label, kategori:kategori(nama))'
		)
		.order('created_at', { ascending: false });

	if (ratingsError && ratingsError.message.toLowerCase().includes('komentar')) {
		const fallbackRes = await locals.supabase
			.from('rating')
			.select(
				'id, user_id, cerita_id, nilai, status_moderasi, created_at, cerita:cerita(id, judul, slug, badge_label, kategori:kategori(nama))'
			)
			.order('created_at', { ascending: false });
		rawRatings = (fallbackRes.data ?? []) as unknown as typeof rawRatings;
		ratingsError = fallbackRes.error;
	}

	if (ratingsError) {
		return {
			ulasan: [] as UlasanItem[],
			loadError: 'Gagal memuat daftar ulasan dari database.'
		};
	}

	const rows = rawRatings ?? [];
	const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));

	const profileMap = new Map<string, { id: string; nama: string; email: string }>();
	if (userIds.length > 0) {
		const { data: profilesData } = await locals.supabase
			.from('profiles')
			.select('id, nama, email')
			.in('id', userIds);

		for (const p of profilesData ?? []) {
			profileMap.set(p.id, p);
		}
	}

	const ulasan: UlasanItem[] = rows.map((row) => {
		const rawCerita = Array.isArray(row.cerita) ? row.cerita[0] : row.cerita;
		const rawKategori = rawCerita?.kategori
			? Array.isArray(rawCerita.kategori)
				? rawCerita.kategori[0]
				: rawCerita.kategori
			: null;
		const record = row as unknown as Record<string, unknown>;

		return {
			id: row.id,
			user_id: row.user_id,
			cerita_id: row.cerita_id,
			nilai: row.nilai,
			komentar: typeof record.komentar === 'string' ? record.komentar : null,
			status_moderasi: row.status_moderasi,
			created_at: row.created_at,
			profile: profileMap.get(row.user_id) ?? null,
			cerita: rawCerita
				? {
						id: rawCerita.id,
						judul: rawCerita.judul,
						slug: rawCerita.slug,
						badge_label: rawCerita.badge_label ?? null,
						kategori_nama: rawKategori?.nama ?? null
					}
				: null
		};
	});

	return {
		ulasan,
		loadError: null
	};
};

export const actions: Actions = {
	approve: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const reviewId = String(formData.get('reviewId') ?? '').trim();

		if (!reviewId) {
			return fail(400, { message: 'ID ulasan tidak valid.' });
		}

		const { error } = await locals.supabase
			.from('rating')
			.update({ status_moderasi: 'tayang' })
			.eq('id', reviewId);

		if (error) {
			return fail(500, { message: 'Gagal menyetujui ulasan.' });
		}

		return {
			success: true,
			action: 'approve',
			message: 'Ulasan berhasil disetujui dan kini berstatus Tayang.'
		};
	},

	reject: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const reviewId = String(formData.get('reviewId') ?? '').trim();

		if (!reviewId) {
			return fail(400, { message: 'ID ulasan tidak valid.' });
		}

		const { error } = await locals.supabase
			.from('rating')
			.update({ status_moderasi: 'ditolak' })
			.eq('id', reviewId);

		if (error) {
			return fail(500, { message: 'Gagal menolak ulasan.' });
		}

		return {
			success: true,
			action: 'reject',
			message: 'Ulasan ditolak dan tidak ditampilkan ke publik.'
		};
	},

	bulkApprove: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const rawIds = String(formData.get('reviewIds') ?? '').trim();
		const reviewIds = rawIds
			.split(',')
			.map((id) => id.trim())
			.filter(Boolean);

		if (reviewIds.length === 0) {
			return fail(400, { message: 'Pilih minimal satu ulasan untuk disetujui.' });
		}

		const { error } = await locals.supabase
			.from('rating')
			.update({ status_moderasi: 'tayang' })
			.in('id', reviewIds);

		if (error) {
			return fail(500, { message: 'Gagal menyetujui ulasan terpilih.' });
		}

		return {
			success: true,
			action: 'bulkApprove',
			approvedIds: reviewIds,
			message: `${reviewIds.length} ulasan terpilih berhasil disetujui.`
		};
	},

	deleteReview: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const reviewId = String(formData.get('reviewId') ?? '').trim();

		if (!reviewId) {
			return fail(400, { message: 'ID ulasan tidak valid.' });
		}

		const { error } = await locals.supabase.from('rating').delete().eq('id', reviewId);

		if (error) {
			return fail(500, { message: 'Gagal menghapus ulasan.' });
		}

		return {
			success: true,
			action: 'deleteReview',
			deletedReviewId: reviewId,
			message: 'Ulasan berhasil dihapus secara permanen.'
		};
	}
};
