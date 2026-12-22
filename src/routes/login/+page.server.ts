import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import type { Profile } from '$lib/types/database';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (
		locals.session &&
		locals.user &&
		locals.profile?.role === 'admin' &&
		locals.profile?.status === 'aktif'
	) {
		redirect(303, '/dashboard');
	}

	const errorParam = url.searchParams.get('error');
	const initialError =
		errorParam === 'unauthorized'
			? 'Akses ditolak. Akun Anda tidak memiliki izin sebagai pengelola data.'
			: null;

	return {
		initialError
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const formData = await request.formData();
		const email = String(formData.get('email') ?? '').trim();
		const password = String(formData.get('password') ?? '');

		// 1. Validasi kolom kosong
		if (!email || !password) {
			return fail(400, {
				error: 'Nama pengguna/email dan kata sandi wajib diisi.',
				email
			});
		}

		// 2. Cek kredensial ke Supabase Auth
		const { data: authData, error: authError } = await locals.supabase.auth.signInWithPassword({
			email,
			password
		});

		if (authError || !authData.user) {
			return fail(401, {
				error: 'Nama pengguna atau kata sandi tidak valid. Silakan periksa kembali.',
				email
			});
		}

		// 3. Cek role === 'admin' dan status === 'aktif' di tabel profiles
		const { data: profileData, error: profileError } = await locals.supabase
			.from('profiles')
			.select('id, role, status')
			.eq('id', authData.user.id)
			.maybeSingle();

		const profile = (profileData as Pick<Profile, 'id' | 'role' | 'status'> | null) ?? null;

		if (profileError || !profile) {
			await locals.supabase.auth.signOut();
			return fail(403, {
				error: 'Profil akun tidak ditemukan atau tidak memiliki akses.',
				email
			});
		}

		if (profile.role !== 'admin') {
			await locals.supabase.auth.signOut();
			return fail(403, {
				error: 'Akses ditolak. Hanya akun pengelola (admin) yang dapat masuk.',
				email
			});
		}

		if (profile.status !== 'aktif') {
			await locals.supabase.auth.signOut();
			return fail(403, {
				error: 'Akun pengelola Anda sedang tidak aktif. Hubungi administrator.',
				email
			});
		}

		// 4. Sukses: arahkan ke halaman dashboard analitik
		redirect(303, '/dashboard');
	}
};
