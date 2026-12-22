import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { redirect, type Handle } from '@sveltejs/kit';
import { env } from '$env/dynamic/public';
import type { Database, Profile } from '$lib/types/database';

const PROTECTED_PATH_PREFIXES = ['/dashboard', '/cerita', '/kategori', '/pengguna', '/ulasan'];

export const handle: Handle = async ({ event, resolve }) => {
	const supabaseUrl = env.PUBLIC_SUPABASE_URL;
	const supabaseAnonKey = env.PUBLIC_SUPABASE_ANON_KEY;

	if (!supabaseUrl || !supabaseAnonKey) {
		console.error(
			'[hooks.server.ts] Missing PUBLIC_SUPABASE_URL or PUBLIC_SUPABASE_ANON_KEY environment variable.'
		);
		throw new Error(
			'Konfigurasi Supabase belum lengkap. Pastikan PUBLIC_SUPABASE_URL dan PUBLIC_SUPABASE_ANON_KEY sudah diatur di Environment Variables.'
		);
	}

	event.locals.supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
		cookies: {
			getAll: () => event.cookies.getAll(),
			setAll: (cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => {
				cookiesToSet.forEach(({ name, value, options }) => {
					try {
						event.cookies.set(name, value, { ...options, path: '/' });
					} catch {
						// Ignore cookie set errors when called after headers are already sent
					}
				});
			}
		}
	}) as unknown as SupabaseClient<Database>;

	event.locals.safeGetSession = async () => {
		const {
			data: { session }
		} = await event.locals.supabase.auth.getSession();

		if (!session) {
			return { session: null, user: null };
		}

		const {
			data: { user },
			error
		} = await event.locals.supabase.auth.getUser();

		if (error || !user) {
			return { session: null, user: null };
		}

		return { session, user };
	};

	const { session, user } = await event.locals.safeGetSession();
	event.locals.session = session;
	event.locals.user = user;
	event.locals.profile = null;

	if (user) {
		const { data: profileData } = await event.locals.supabase
			.from('profiles')
			.select('*')
			.eq('id', user.id)
			.maybeSingle();

		event.locals.profile = (profileData as Profile | null) ?? null;
	}

	const isAppRoute =
		event.route.id?.startsWith('/(app)') ||
		PROTECTED_PATH_PREFIXES.some((prefix) => event.url.pathname.startsWith(prefix));

	if (isAppRoute) {
		if (!session || !user) {
			redirect(303, '/login');
		}

		if (event.locals.profile?.role !== 'admin') {
			redirect(303, '/login?error=unauthorized');
		}
	}

	return resolve(event, {
		filterSerializedResponseHeaders(name) {
			return name === 'content-range' || name === 'x-supabase-api-version';
		}
	});
};
