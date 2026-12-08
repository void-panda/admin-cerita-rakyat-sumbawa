import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { Profile, UserStatus } from '$lib/types/database';

export interface UserActivityStats {
	ceritaDibaca: number;
	ceritaFavorit: number;
	ulasanDikirim: number;
	terakhirAktif: string | null;
}

export interface PenggunaItem extends Profile {
	stats: UserActivityStats;
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
		redirect(303, '/login');
	}

	const [profilesRes, ratingsRes, riwayatRes, favoritRes] = await Promise.all([
		locals.supabase
			.from('profiles')
			.select('id, nama, email, role, status, created_at')
			.order('created_at', { ascending: false }),
		locals.supabase.from('rating').select('user_id'),
		locals.supabase.from('riwayat_bacaan').select('user_id, last_read_at'),
		locals.supabase.from('favorit').select('user_id')
	]);

	if (profilesRes.error) {
		return {
			users: [] as PenggunaItem[],
			currentUserId: locals.user.id,
			loadError: 'Gagal memuat daftar pengguna dari database.'
		};
	}

	const ulasanCount = new Map<string, number>();
	if (!ratingsRes.error && ratingsRes.data) {
		for (const row of ratingsRes.data) {
			ulasanCount.set(row.user_id, (ulasanCount.get(row.user_id) ?? 0) + 1);
		}
	}

	const dibacaCount = new Map<string, number>();
	const lastActiveMap = new Map<string, string>();
	if (!riwayatRes.error && riwayatRes.data) {
		for (const row of riwayatRes.data) {
			dibacaCount.set(row.user_id, (dibacaCount.get(row.user_id) ?? 0) + 1);
			const prev = lastActiveMap.get(row.user_id);
			if (!prev || row.last_read_at > prev) {
				lastActiveMap.set(row.user_id, row.last_read_at);
			}
		}
	}

	const favoritCount = new Map<string, number>();
	if (!favoritRes.error && favoritRes.data) {
		for (const row of favoritRes.data) {
			favoritCount.set(row.user_id, (favoritCount.get(row.user_id) ?? 0) + 1);
		}
	}

	const users: PenggunaItem[] = (profilesRes.data ?? []).map((p) => ({
		...p,
		stats: {
			ceritaDibaca: dibacaCount.get(p.id) ?? 0,
			ceritaFavorit: favoritCount.get(p.id) ?? 0,
			ulasanDikirim: ulasanCount.get(p.id) ?? 0,
			terakhirAktif: lastActiveMap.get(p.id) ?? null
		}
	}));

	return {
		users,
		currentUserId: locals.user.id,
		loadError: null
	};
};

export const actions: Actions = {
	toggleStatus: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const userId = String(formData.get('userId') ?? '').trim();
		const nextStatus = String(formData.get('nextStatus') ?? '').trim() as UserStatus;

		if (!userId || (nextStatus !== 'aktif' && nextStatus !== 'nonaktif')) {
			return fail(400, { message: 'Parameter status pengguna tidak valid.' });
		}

		if (userId === locals.user.id) {
			return fail(400, { message: 'Anda tidak dapat memblokir akun Anda sendiri.' });
		}

		const { error } = await locals.supabase
			.from('profiles')
			.update({ status: nextStatus })
			.eq('id', userId);

		if (error) {
			return fail(500, { message: 'Gagal memperbarui status akun pengguna.' });
		}

		return {
			success: true,
			action: 'toggleStatus',
			message:
				nextStatus === 'nonaktif'
					? 'Akun pengguna berhasil diblokir (nonaktif).'
					: 'Akun pengguna berhasil diaktifkan kembali.'
		};
	},

	deleteUser: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const userId = String(formData.get('userId') ?? '').trim();

		if (!userId) {
			return fail(400, { message: 'ID pengguna tidak valid.' });
		}

		if (userId === locals.user.id) {
			return fail(400, { message: 'Anda tidak dapat menghapus akun Anda sendiri.' });
		}

		const { error } = await locals.supabase.from('profiles').delete().eq('id', userId);

		if (error) {
			return fail(500, { message: 'Gagal menghapus akun pengguna.' });
		}

		return {
			success: true,
			action: 'deleteUser',
			deletedUserId: userId,
			message: 'Akun pengguna berhasil dihapus dari sistem.'
		};
	},

	bulkStatus: async ({ request, locals }) => {
		if (!locals.session || !locals.user || locals.profile?.role !== 'admin') {
			return fail(401, { message: 'Akses ditolak. Silakan login sebagai admin.' });
		}

		const formData = await request.formData();
		const rawIds = String(formData.get('userIds') ?? '').trim();
		const nextStatus = String(formData.get('nextStatus') ?? '').trim() as UserStatus;

		if (nextStatus !== 'aktif' && nextStatus !== 'nonaktif') {
			return fail(400, { message: 'Parameter status pengguna tidak valid.' });
		}

		const userIds = rawIds
			.split(',')
			.map((id) => id.trim())
			.filter((id) => Boolean(id) && id !== locals.user?.id);

		if (userIds.length === 0) {
			return fail(400, { message: 'Pilih minimal satu pengguna selain akun Anda sendiri.' });
		}

		const { error } = await locals.supabase
			.from('profiles')
			.update({ status: nextStatus })
			.in('id', userIds);

		if (error) {
			return fail(500, { message: 'Gagal memperbarui status pengguna terpilih.' });
		}

		return {
			success: true,
			action: 'bulkStatus',
			message:
				nextStatus === 'nonaktif'
					? `${userIds.length} pengguna berhasil dinonaktifkan.`
					: `${userIds.length} pengguna berhasil diaktifkan.`
		};
	}
};
