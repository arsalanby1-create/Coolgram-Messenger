// Client-side image compression and high-capacity file encoding for Firestore transport
import { readStoredLanguage } from './settings';

export function formatBytes(bytes: number): string {
  const lang = readStoredLanguage();
  if (lang === 'en') {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (lang === 'ar') {
    if (bytes < 1024) return `${bytes} بايت`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} كيلوبايت`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} ميجابايت`;
  }
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} مگابایت`;
}

export async function compressImageFile(
  file: File,
  maxWidth = 1280,
  maxBytes = 420000
): Promise<{ dataUrl: string; size: number; mime: string }> {
  const lang = readStoredLanguage();
  const encodeCanvas = (
    canvas: HTMLCanvasElement,
    mime: string,
    quality: number
  ): string => {
    const out = canvas.toDataURL(mime, quality);
    if (mime === 'image/webp' && !out.startsWith('data:image/webp')) {
      return canvas.toDataURL('image/jpeg', quality);
    }
    return out;
  };

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () =>
          reject(
            new Error(
              lang === 'en'
                ? 'Unsupported image format'
                : lang === 'ar'
                ? 'تنسيق الصورة غير مدعوم'
                : 'فرمت تصویر پشتیبانی نمی‌شود'
            )
          );
        el.src = objectUrl!;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    let width = sourceWidth;
    let height = sourceHeight;
    if (width > maxWidth) {
      height = Math.round((height * maxWidth) / width);
      width = maxWidth;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(
        lang === 'en'
          ? 'Error processing image'
          : lang === 'ar'
          ? 'خطأ في معالجة الصورة'
          : 'خطا در پردازش تصویر'
      );
    }
    ctx.drawImage(drawSource, 0, 0, width, height);

    let dataUrl = encodeCanvas(canvas, 'image/webp', 0.82);

    if (dataUrl.length > maxBytes) {
      dataUrl = encodeCanvas(canvas, 'image/webp', 0.62);
    }

    if (dataUrl.length > maxBytes) {
      const scale = Math.max(0.45, Math.sqrt(maxBytes / dataUrl.length) * 0.92);
      canvas.width = Math.max(240, Math.round(width * scale));
      canvas.height = Math.max(240, Math.round(height * scale));
      ctx.drawImage(drawSource, 0, 0, canvas.width, canvas.height);
      dataUrl = encodeCanvas(canvas, 'image/webp', 0.68);
    }

    return {
      dataUrl,
      size: Math.round((dataUrl.length * 3) / 4),
      mime: dataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg',
    };
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export async function readBinaryFileAsDataUrl(
  file: File,
  maxRawBytes: number
): Promise<{ dataUrl: string; size: number; mime: string }> {
  const lang = readStoredLanguage();
  if (file.size > maxRawBytes) {
    throw new Error(
      lang === 'en'
        ? `File size (${formatBytes(file.size)}) exceeds the limit (${formatBytes(maxRawBytes)}).`
        : lang === 'ar'
        ? `حجم الملف (${formatBytes(file.size)}) يتجاوز الحد المسموح (${formatBytes(maxRawBytes)}).`
        : `حجم فایل (${formatBytes(file.size)}) بیش از حد مجاز (${formatBytes(maxRawBytes)}) است.`
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(
        new Error(
          lang === 'en'
            ? 'Error reading file'
            : lang === 'ar'
            ? 'خطأ في قراءة الملف'
            : 'خطا در خواندن فایل'
        )
      );
    reader.onload = () => {
      resolve({
        dataUrl: String(reader.result),
        size: Math.round(file.size),
        mime: file.type || 'application/octet-stream',
      });
    };
    reader.readAsDataURL(file);
  });
}

export function splitDataIntoChunks(data: string, chunkSize = 780000): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    chunks.push(data.slice(i, i + chunkSize));
  }
  return chunks;
}

export function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function pickSupportedVideoMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export async function readVideoFileAsDataUrl(
  file: File,
  maxRawBytes = 8 * 1024 * 1024
): Promise<{ dataUrl: string; size: number; mime: string }> {
  const lang = readStoredLanguage();
  if (!file.type.startsWith('video/')) {
    throw new Error(
      lang === 'en'
        ? 'Please select a valid video file.'
        : lang === 'ar'
        ? 'يرجى اختيار ملف فيديو صالح.'
        : 'لطفاً یک فایل ویدیویی معتبر انتخاب کنید.'
    );
  }
  return readBinaryFileAsDataUrl(file, maxRawBytes);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  const lang = readStoredLanguage();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(
        new Error(
          lang === 'en'
            ? 'Error processing audio file'
            : lang === 'ar'
            ? 'خطأ في معالجة الملف الصوتي'
            : 'خطا در پردازش فایل صوتی'
        )
      );
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlobUrl(dataUrl: string, fallbackMime = 'video/webm'): string {
  if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return dataUrl;
    const meta = dataUrl.slice(5, commaIdx);
    const rawMime = meta.replace(/;base64$/i, '').trim();
    const mime =
      !rawMime || rawMime === 'application/octet-stream'
        ? fallbackMime
        : rawMime;
    const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
    if (!b64) return dataUrl;
    const binStr = atob(b64);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return dataUrl;
  }
}

export function formatAudioDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function isAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(file.name);
}

export function parseAudioFileTitleArtist(filename: string): { title: string; artist: string } {
  const base = filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const dashSplit = base.split(/\s+[-—–]\s+/);
  if (dashSplit.length >= 2) {
    const artist = dashSplit[0].trim().slice(0, 80);
    const title = dashSplit.slice(1).join(' - ').trim().slice(0, 120);
    if (title) {
      return { title, artist };
    }
  }
  return {
    title: (base || 'Music Track').slice(0, 120),
    artist: '',
  };
}

export function getAudioDurationFromFileOrUrl(fileOrUrl: File | string): Promise<number> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(0);
      return;
    }
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const isFile = typeof fileOrUrl !== 'string';
    const src = isFile ? URL.createObjectURL(fileOrUrl) : fileOrUrl;
    let settled = false;

    const cleanup = (dur: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      if (isFile) {
        try {
          URL.revokeObjectURL(src);
        } catch {
          // ignore
        }
      }
      const safe = Number.isFinite(dur) && dur > 0 ? Math.min(7200, Math.round(dur)) : 0;
      resolve(safe);
    };

    const timer = window.setTimeout(() => cleanup(0), 4000);
    audio.onloadedmetadata = () => cleanup(audio.duration);
    audio.onerror = () => cleanup(0);
    audio.src = src;
  });
}

