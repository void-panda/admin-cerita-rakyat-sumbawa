import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.session && locals.user && locals.profile?.role === 'admin') {
		redirect(303, '/dashboard');
	}

	redirect(303, '/login');
};
