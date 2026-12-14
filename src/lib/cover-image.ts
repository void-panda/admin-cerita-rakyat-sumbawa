export const COVER_STORAGE_BUCKET = 'cerita-covers';
export const MAX_COVER_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_COVER_DIMENSION = 1200;
export const ALLOWED_COVER_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const DRIVE_PATTERNS: RegExp[] = [
	/^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i,
	/^https?:\/\/(?:drive|docs)\.google\.com\/(?:open|uc|thumbnail)\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i
];

export type NormalizedCoverUrlResult = {
	url: string;
	convertedFromDrive: boolean;
};

/**
 * Normalizes a cover URL and converts Google Drive share/view links into
 * direct image URLs so they can render in <img> and Flutter CachedNetworkImage.
 */
export function normalizeCoverImageUrl(rawUrl: string): NormalizedCoverUrlResult {
	const trimmed = rawUrl.trim();
	if (!trimmed) {
		return { url: '', convertedFromDrive: false };
	}

	for (const pattern of DRIVE_PATTERNS) {
		const match = trimmed.match(pattern);
		if (match?.[1]) {
			return {
				url: `https://lh3.googleusercontent.com/d/${match[1]}`,
				convertedFromDrive: true
			};
		}
	}

	return { url: trimmed, convertedFromDrive: false };
}

/**
 * Extracts the storage object path inside the given Supabase Storage public URL.
 * Returns null if the URL does not point to that bucket.
 */
export function extractStoragePathFromPublicUrl(
	url: string | null | undefined,
	bucket: string = COVER_STORAGE_BUCKET
): string | null {
	if (!url) return null;
	const marker = `/storage/v1/object/public/${bucket}/`;
	const idx = url.indexOf(marker);
	if (idx === -1) return null;

	const afterMarker = url.slice(idx + marker.length).split('?')[0].split('#')[0];
	if (!afterMarker) return null;
	try {
		return decodeURIComponent(afterMarker);
	} catch {
		return afterMarker;
	}
}

export function validateCoverImageFile(file: File): string | null {
	if (!ALLOWED_COVER_MIME_TYPES.includes(file.type as (typeof ALLOWED_COVER_MIME_TYPES)[number])) {
		return 'Format gambar harus JPG, PNG, atau WebP.';
	}
	if (file.size > MAX_COVER_FILE_BYTES) {
		return 'Ukuran file maksimal 5 MB.';
	}
	return null;
}

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type CompressedCoverImage = {
	blob: Blob;
	contentType: 'image/webp' | 'image/jpeg';
	extension: 'webp' | 'jpg';
	originalSize: number;
	compressedSize: number;
	width: number;
	height: number;
};

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
		img.src = src;
	});
}

function canvasToBlob(
	canvas: HTMLCanvasElement,
	type: string,
	quality: number
): Promise<Blob | null> {
	return new Promise((resolve) => {
		canvas.toBlob((blob) => resolve(blob), type, quality);
	});
}

/**
 * Resizes an image proportionally to at most MAX_COVER_DIMENSION px and compresses
 * it to WebP (falling back to JPEG if the browser does not encode WebP).
 */
export async function compressCoverImage(file: File): Promise<CompressedCoverImage> {
	const objectUrl = URL.createObjectURL(file);
	try {
		const img = await loadHtmlImage(objectUrl);
		const srcW = img.naturalWidth || img.width;
		const srcH = img.naturalHeight || img.height;

		if (!srcW || !srcH) {
			throw new Error('Dimensi gambar tidak valid.');
		}

		const scale = Math.min(1, MAX_COVER_DIMENSION / Math.max(srcW, srcH));
		const targetW = Math.max(1, Math.round(srcW * scale));
		const targetH = Math.max(1, Math.round(srcH * scale));

		const canvas = document.createElement('canvas');
		canvas.width = targetW;
		canvas.height = targetH;

		const ctx = canvas.getContext('2d');
		if (!ctx) {
			throw new Error('Canvas tidak tersedia di browser.');
		}

		ctx.drawImage(img, 0, 0, targetW, targetH);

		let blob = await canvasToBlob(canvas, 'image/webp', 0.82);
		let contentType: 'image/webp' | 'image/jpeg' = 'image/webp';
		let extension: 'webp' | 'jpg' = 'webp';

		// Fallback to JPEG if browser returns non-WebP or fails WebP encoding
		if (!blob || blob.type !== 'image/webp') {
			blob = await canvasToBlob(canvas, 'image/jpeg', 0.84);
			contentType = 'image/jpeg';
			extension = 'jpg';
		}

		if (!blob) {
			throw new Error('Gagal mengompresi gambar.');
		}

		return {
			blob,
			contentType,
			extension,
			originalSize: file.size,
			compressedSize: blob.size,
			width: targetW,
			height: targetH
		};
	} finally {
		URL.revokeObjectURL(objectUrl);
	}
}

export function buildCoverObjectPath(slug: string, extension: 'webp' | 'jpg'): string {
	const safeSlug =
		slug
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9-]+/g, '-')
			.replace(/^-|-$/g, '') || 'cerita';
	const suffix =
		typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
			? crypto.randomUUID().slice(0, 8)
			: Math.random().toString(36).slice(2, 10);
	return `${safeSlug}-${Date.now()}-${suffix}.${extension}`;
}
