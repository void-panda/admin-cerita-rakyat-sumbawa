import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { Database, Profile } from '$lib/types/database';

declare global {
	namespace App {
		interface Locals {
			supabase: SupabaseClient<Database>;
			safeGetSession: () => Promise<{ session: Session | null; user: User | null }>;
			session: Session | null;
			user: User | null;
			profile: Profile | null;
		}
		interface PageData {
			session: Session | null;
			user: User | null;
			profile: Profile | null;
		}
	}
}

export {};
