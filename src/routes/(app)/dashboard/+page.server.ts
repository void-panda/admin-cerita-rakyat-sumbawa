import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

function isAdmin(locals: App.Locals): boolean {
	return Boolean(locals.session && locals.user && locals.profile?.role === 'admin');
}

export interface AnalyticsCeritaRow {
	id: string;
	judul: string;
	slug: string;
	kategori_id: string;
	kategori_nama: string;
	jumlah_dibaca: number;
	estimasi_baca: number;
	is_published: boolean;
	created_at: string;
}

export interface AnalyticsKategoriRow {
	id: string;
	nama: string;
	slug: string;
}

export interface AnalyticsProfileRow {
	id: string;
	role: string;
	status: string;
	created_at: string;
}

export interface AnalyticsRiwayatRow {
	cerita_id: string;
	persen_baca: number;
	last_read_at: string;
}

export interface AnalyticsFavoritRow {
	cerita_id: string;
	created_at: string;
}

export interface AnalyticsRatingRow {
	cerita_id: string;
	nilai: number;
	status_moderasi: string;
	created_at: string;
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!isAdmin(locals)) {
		redirect(303, '/login');
	}

	const [ceritaRes, kategoriRes, profilesRes, riwayatRes, favoritRes, ratingRes] =
		await Promise.all([
			locals.supabase
				.from('cerita')
				.select(
					'id, judul, slug, kategori_id, jumlah_dibaca, estimasi_baca, is_published, created_at, kategori:kategori_id(nama)'
				)
				.order('jumlah_dibaca', { ascending: false }),
			locals.supabase
				.from('kategori')
				.select('id, nama, slug')
				.order('urutan', { ascending: true }),
			locals.supabase.from('profiles').select('id, role, status, created_at'),
			locals.supabase
				.from('riwayat_bacaan')
				.select('cerita_id, persen_baca, last_read_at'),
			locals.supabase.from('favorit').select('cerita_id, created_at'),
			locals.supabase
				.from('rating')
				.select('cerita_id, nilai, status_moderasi, created_at')
		]);

	const loadError =
		ceritaRes.error?.message ||
		kategoriRes.error?.message ||
		profilesRes.error?.message ||
		null;

	const ceritaList: AnalyticsCeritaRow[] = (ceritaRes.data ?? []).map((row) => {
		const rawKat = (row as { kategori?: { nama?: string } | Array<{ nama?: string }> | null })
			.kategori;
		const katObj = Array.isArray(rawKat) ? rawKat[0] : rawKat;
		return {
			id: row.id,
			judul: row.judul,
			slug: row.slug,
			kategori_id: row.kategori_id,
			kategori_nama: katObj?.nama ?? 'Umum',
			jumlah_dibaca: Number(row.jumlah_dibaca) || 0,
			estimasi_baca: Number(row.estimasi_baca) || 5,
			is_published: Boolean(row.is_published),
			created_at: row.created_at
		};
	});

	return {
		ceritaList,
		kategoriList: (kategoriRes.data ?? []) as AnalyticsKategoriRow[],
		profiles: (profilesRes.data ?? []) as AnalyticsProfileRow[],
		riwayatList: (riwayatRes.data ?? []) as AnalyticsRiwayatRow[],
		favoritList: (favoritRes.data ?? []) as AnalyticsFavoritRow[],
		ratingList: (ratingRes.data ?? []) as AnalyticsRatingRow[],
		loadError
	};
};
