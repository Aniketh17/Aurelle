/**
 * On-device OCR and image preparation (Phase 7). Everything happens on the phone: the image is
 * compressed, fingerprinted and read by Tesseract.js served from our own origin.
 */

/** Downscale + grayscale + WebP (JPEG fallback on Safari) so a receipt is ~100–300 KB. */
export async function prepareImage(file: File | Blob, maxSide = 1600): Promise<{ blob: Blob; mime: 'image/webp' | 'image/jpeg' }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'grayscale(1) contrast(1.15)';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  for (const [mime, q] of [
    ['image/webp', 0.72],
    ['image/jpeg', 0.75],
  ] as const) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, q));
    // Safari may ignore WebP and hand back PNG; only accept what we asked for.
    if (blob && blob.type === mime && blob.size < 1_900_000) return { blob, mime };
  }
  throw new Error('This image is too large to store. Try a closer photo.');
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Read text from an image. Lazy-loads the engine (~15 MB, cached after first use). */
export async function recognise(blob: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1 /* LSTM only */, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/',
    langPath: '/ocr/',
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(blob);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
