import { Attachment } from '../types';

// In-memory ObjectURL cache keyed by attachment fileName for instant rendering across views
const attachmentUrlCache = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string | null>>();

export function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      // Allow localhost / explicit http(s) hosts
      if (!/^https?:\/\//i.test(trimmed) && parsed.hostname !== 'localhost') return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatLinkDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
    const combined = `${host}${path}`;
    return combined.length > 44 ? `${combined.slice(0, 41)}...` : combined;
  } catch {
    return url;
  }
}

export function openAttachmentLink(rawUrl: string): void {
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized) return;
  if (window.electronAPI?.openExternalUrl) {
    window.electronAPI.openExternalUrl(normalized).catch(() => {
      window.open(normalized, '_blank', 'noopener,noreferrer');
    });
    return;
  }
  window.open(normalized, '_blank', 'noopener,noreferrer');
}

export function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid data URL'));
      } else {
        resolve(result.slice(commaIdx + 1));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export function cacheAttachmentBlob(fileName: string, blob: Blob): string {
  const existing = attachmentUrlCache.get(fileName);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  attachmentUrlCache.set(fileName, url);
  return url;
}

export function getCachedAttachmentSrc(att: Attachment): string | null {
  if (att.fileName) {
    const cached = attachmentUrlCache.get(att.fileName);
    if (cached) return cached;
  }
  if (att.dataUrl) return att.dataUrl;
  return null;
}

export async function loadAttachmentSrc(att: Attachment, forceReload = false): Promise<string | null> {
  if (att.fileName) {
    if (!forceReload) {
      const cached = attachmentUrlCache.get(att.fileName);
      if (cached) return cached;
    }
    if (window.electronAPI?.readAttachment) {
      const key = att.fileName;
      if (!forceReload && inFlightLoads.has(key)) {
        return inFlightLoads.get(key)!;
      }
      const promise = (async () => {
        try {
          const res = await window.electronAPI!.readAttachment!(key);
          if (!res?.base64) return att.dataUrl || null;
          const mime = att.mimeType || res.mimeType || 'application/octet-stream';
          const blob = base64ToBlob(res.base64, mime);
          const url = URL.createObjectURL(blob);
          const prev = attachmentUrlCache.get(key);
          if (prev && prev !== url) {
            try {
              URL.revokeObjectURL(prev);
            } catch {}
          }
          attachmentUrlCache.set(key, url);
          return url;
        } catch {
          return att.dataUrl || null;
        } finally {
          inFlightLoads.delete(key);
        }
      })();
      inFlightLoads.set(key, promise);
      return promise;
    }
  }
  return att.dataUrl || null;
}

export async function compressImageFile(
  file: File
): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  const MAX_DIM = 1600;
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl;
      });

      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width >= height) {
          height = Math.max(1, Math.round((height * MAX_DIM) / width));
          width = MAX_DIM;
        } else {
          width = Math.max(1, Math.round((width * MAX_DIM) / height));
          height = MAX_DIM;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0, width, height);

      // Prefer WebP for compact Syncthing sync; fallback to JPEG
      const webpBlob = await new Promise<Blob | null>((res) =>
        canvas.toBlob((b) => res(b), 'image/webp', 0.82)
      );
      if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
        return { blob: webpBlob, mimeType: 'image/webp', ext: 'webp' };
      }

      const jpegBlob = await new Promise<Blob | null>((res) =>
        canvas.toBlob((b) => res(b), 'image/jpeg', 0.84)
      );
      if (jpegBlob && jpegBlob.size > 0) {
        return { blob: jpegBlob, mimeType: 'image/jpeg', ext: 'jpg' };
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fallback to raw file if canvas compression is unavailable
  }

  const rawType = file.type || 'image/jpeg';
  const ext = rawType.includes('png')
    ? 'png'
    : rawType.includes('webp')
    ? 'webp'
    : rawType.includes('gif')
    ? 'gif'
    : 'jpg';
  return { blob: file, mimeType: rawType, ext };
}

export async function createImageAttachmentFromFile(file: File): Promise<Attachment> {
  const { blob, mimeType, ext } = await compressImageFile(file);
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 7);
  const id = `att-${now}-${rand}`;
  const fileName = `img-${now}-${rand}.${ext}`;
  const base64 = await blobToBase64(blob);

  const cleanName = (file.name || '').trim() || `Image.${ext}`;

  if (window.electronAPI?.saveAttachment) {
    const saved = await window.electronAPI.saveAttachment(fileName, base64);
    if (saved) {
      cacheAttachmentBlob(fileName, blob);
      return {
        id,
        type: 'image',
        name: cleanName,
        fileName,
        mimeType,
        createdAt: new Date().toISOString(),
      };
    }
  }

  return {
    id,
    type: 'image',
    name: cleanName,
    mimeType,
    dataUrl: `data:${mimeType};base64,${base64}`,
    createdAt: new Date().toISOString(),
  };
}

export function getPreferredAudioMimeType(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    const candidates: { mimeType: string; ext: string }[] = [
      { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
      { mimeType: 'audio/webm', ext: 'webm' },
      { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
      { mimeType: 'audio/mp4', ext: 'm4a' },
    ];
    for (const c of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
      } catch {}
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export async function createAudioAttachmentFromBlob(
  blob: Blob,
  ext: string,
  durationSec: number
): Promise<Attachment> {
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 7);
  const id = `att-${now}-${rand}`;
  const cleanExt = ext || 'webm';
  const fileName = `aud-${now}-${rand}.${cleanExt}`;
  const mimeType = blob.type || (cleanExt === 'm4a' ? 'audio/mp4' : cleanExt === 'ogg' ? 'audio/ogg' : 'audio/webm');
  const base64 = await blobToBase64(blob);

  const d = new Date(now);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const label = `Voice ${hh}:${mm}`;

  if (window.electronAPI?.saveAttachment) {
    const saved = await window.electronAPI.saveAttachment(fileName, base64);
    if (saved) {
      cacheAttachmentBlob(fileName, blob);
      return {
        id,
        type: 'audio',
        name: label,
        fileName,
        mimeType,
        durationSec: Math.max(0, Math.round(durationSec)),
        createdAt: new Date().toISOString(),
      };
    }
  }

  return {
    id,
    type: 'audio',
    name: label,
    mimeType,
    durationSec: Math.max(0, Math.round(durationSec)),
    dataUrl: `data:${mimeType};base64,${base64}`,
    createdAt: new Date().toISOString(),
  };
}
