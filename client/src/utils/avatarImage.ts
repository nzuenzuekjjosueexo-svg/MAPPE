const ACCEPTED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_SOURCE_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_DATA_URL_LENGTH = 65_000;

export function isAcceptedAvatarMime(mime: string): boolean {
  return ACCEPTED_MIME_TYPES.has(mime.toLowerCase());
}

export function isAvatarDataUrlWithinLimit(dataUrl: string): boolean {
  return (
    typeof dataUrl === 'string' &&
    dataUrl.length > 0 &&
    dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
  );
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossible de lire cette image.'));
    img.src = src;
  });
}

function encodeCanvasSquare(
  source: CanvasImageSource,
  srcX: number,
  srcY: number,
  srcSize: number,
  targetSize: number,
  mime: 'image/webp' | 'image/jpeg',
  quality: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Traitement d’image indisponible sur ce navigateur.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, srcX, srcY, srcSize, srcSize, 0, 0, targetSize, targetSize);
  return canvas.toDataURL(mime, quality);
}

/**
 * Recadre l'image au centre en carré 128×128 et la compresse sous 65 Ko
 * pour un transfert et un stockage instantanés sans dépendance externe.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file) {
    throw new Error('Aucun fichier sélectionné.');
  }
  if (!isAcceptedAvatarMime(file.type)) {
    throw new Error('Format non supporté. Utilisez une image PNG, JPG ou WebP.');
  }
  if (file.size <= 0 || file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error('Image trop volumineuse (10 Mo maximum).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(objectUrl);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w < 8 || h < 8) {
      throw new Error('Image invalide ou trop petite.');
    }

    const side = Math.min(w, h);
    const sx = Math.floor((w - side) / 2);
    const sy = Math.floor((h - side) / 2);

    const attempts: Array<{ size: number; mime: 'image/webp' | 'image/jpeg'; quality: number }> = [
      { size: 128, mime: 'image/webp', quality: 0.84 },
      { size: 128, mime: 'image/webp', quality: 0.68 },
      { size: 128, mime: 'image/jpeg', quality: 0.82 },
      { size: 128, mime: 'image/jpeg', quality: 0.66 },
      { size: 96, mime: 'image/jpeg', quality: 0.68 },
    ];

    for (const attempt of attempts) {
      const dataUrl = encodeCanvasSquare(
        img,
        sx,
        sy,
        side,
        attempt.size,
        attempt.mime,
        attempt.quality,
      );
      if (isAvatarDataUrlWithinLimit(dataUrl)) {
        return dataUrl;
      }
    }

    throw new Error('Impossible de compresser suffisamment cette image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
