import { createBrowserSupabaseClient } from '$lib/supabase';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ data, depends }) => {
	depends('supabase:auth');

	const supabase = createBrowserSupabaseClient();

	return {
		supabase,
		session: data.session,
		user: data.user,
		profile: data.profile
	};
};
