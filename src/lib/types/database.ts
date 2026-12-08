export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type UserRole = 'admin' | 'pembaca';
export type UserStatus = 'aktif' | 'nonaktif';
export type StatusModerasi = 'menunggu' | 'tayang' | 'ditolak';

export type Kategori = {
	id: string;
	nama: string;
	slug: string;
	deskripsi: string | null;
	ikon: string | null;
	urutan: number;
	created_at: string;
};

export type Tokoh = {
	id: string;
	nama: string;
	slug: string;
	deskripsi: string | null;
	peran: string | null;
	gambar: string | null;
	created_at: string;
};

export type Cerita = {
	id: string;
	kategori_id: string;
	judul: string;
	slug: string;
	sinopsis: string;
	isi_cerita: string;
	gambar_cover: string | null;
	badge_label: string | null;
	estimasi_baca: number;
	jumlah_dibaca: number;
	is_published: boolean;
	tokoh?: string[];
	created_at: string;
	updated_at: string;
	kategori?: Kategori;
};

export type CeritaTokoh = {
	cerita_id: string;
	tokoh_id: string;
};

export type NilaiMoral = {
	id: string;
	cerita_id: string;
	isi_moral: string;
	created_at: string;
};

export type Favorit = {
	id: string;
	user_id: string;
	cerita_id: string;
	created_at: string;
	updated_at: string;
};

export type RiwayatBacaan = {
	id: string;
	user_id: string;
	cerita_id: string;
	persen_baca: number;
	last_read_at: string;
};

export type Profile = {
	id: string;
	nama: string;
	email: string;
	role: UserRole;
	status: UserStatus;
	created_at: string;
};

export type Ulasan = {
	id: string;
	user_id: string;
	cerita_id: string;
	nilai: number;
	komentar: string | null;
	status_moderasi: StatusModerasi;
	created_at: string;
	profile?: Pick<Profile, 'id' | 'nama' | 'email'>;
	cerita?: Pick<Cerita, 'id' | 'judul' | 'slug'>;
};

export type Rating = Ulasan;

export type Database = {
	__InternalSupabase: {
		PostgrestVersion: '12';
	};
	public: {
		Tables: {
			kategori: {
				Row: Kategori;
				Insert: Omit<Kategori, 'id' | 'created_at'> & {
					id?: string;
					created_at?: string;
				};
				Update: Partial<Omit<Kategori, 'id' | 'created_at'>>;
				Relationships: [];
			};
			tokoh: {
				Row: Tokoh;
				Insert: Omit<Tokoh, 'id' | 'created_at'> & {
					id?: string;
					created_at?: string;
				};
				Update: Partial<Omit<Tokoh, 'id' | 'created_at'>>;
				Relationships: [];
			};
			cerita: {
				Row: Omit<Cerita, 'kategori'>;
				Insert: Omit<Cerita, 'id' | 'created_at' | 'updated_at' | 'jumlah_dibaca' | 'kategori'> & {
					id?: string;
					jumlah_dibaca?: number;
					created_at?: string;
					updated_at?: string;
				};
				Update: Partial<Omit<Cerita, 'id' | 'created_at' | 'kategori'>>;
				Relationships: [
					{
						foreignKeyName: 'cerita_kategori_id_fkey';
						columns: ['kategori_id'];
						isOneToOne: false;
						referencedRelation: 'kategori';
						referencedColumns: ['id'];
					}
				];
			};
			cerita_tokoh: {
				Row: CeritaTokoh;
				Insert: CeritaTokoh;
				Update: Partial<CeritaTokoh>;
				Relationships: [];
			};
			nilai_moral: {
				Row: NilaiMoral;
				Insert: Omit<NilaiMoral, 'id' | 'created_at'> & {
					id?: string;
					created_at?: string;
				};
				Update: Partial<Omit<NilaiMoral, 'id' | 'created_at'>>;
				Relationships: [];
			};
			favorit: {
				Row: Favorit;
				Insert: Omit<Favorit, 'id' | 'created_at' | 'updated_at'> & {
					id?: string;
					created_at?: string;
					updated_at?: string;
				};
				Update: Partial<Omit<Favorit, 'id' | 'created_at'>>;
				Relationships: [];
			};
			riwayat_bacaan: {
				Row: RiwayatBacaan;
				Insert: Omit<RiwayatBacaan, 'id' | 'last_read_at'> & {
					id?: string;
					last_read_at?: string;
				};
				Update: Partial<Omit<RiwayatBacaan, 'id'>>;
				Relationships: [];
			};
			profiles: {
				Row: Profile;
				Insert: Omit<Profile, 'created_at'> & {
					created_at?: string;
				};
				Update: Partial<Omit<Profile, 'id' | 'created_at'>>;
				Relationships: [];
			};
			rating: {
				Row: Omit<Ulasan, 'profile' | 'cerita'>;
				Insert: Omit<Ulasan, 'id' | 'created_at' | 'profile' | 'cerita'> & {
					id?: string;
					created_at?: string;
				};
				Update: Partial<Omit<Ulasan, 'id' | 'created_at' | 'profile' | 'cerita'>>;
				Relationships: [
					{
						foreignKeyName: 'rating_cerita_id_fkey';
						columns: ['cerita_id'];
						isOneToOne: false;
						referencedRelation: 'cerita';
						referencedColumns: ['id'];
					}
				];
			};
		};
		Views: {
			[_ in never]: never;
		};
		Functions: {
			increment_cerita_views: {
				Args: { p_cerita_id: string };
				Returns: undefined;
			};
		};
		Enums: {
			user_role: UserRole;
			status_moderasi: StatusModerasi;
		};
		CompositeTypes: {
			[_ in never]: never;
		};
	};
};
