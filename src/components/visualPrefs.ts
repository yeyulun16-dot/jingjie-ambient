import type { VisualStageMode } from '../types/mixer';

export const VISUAL_MODE_KEY = 'jingjie:visual-mode:v1';
export const CUSTOM_PHOTO_KEY = 'jingjie:custom-photo:v1';
const CONSOLE_KEY = 'jingjie:console-collapsed:v1';
type ConsoleLayout = Record<VisualStageMode, boolean>;

export function loadConsoleLayout(): ConsoleLayout {
  const defaults = { window: true, hardware: false };
  try {
    const saved = JSON.parse(window.localStorage.getItem(CONSOLE_KEY) ?? 'null');
    return {
      window: typeof saved?.window === 'boolean' ? saved.window : defaults.window,
      hardware: typeof saved?.hardware === 'boolean' ? saved.hardware : defaults.hardware,
    };
  } catch {
    return defaults;
  }
}

export function saveConsoleLayout(layout: ConsoleLayout): void {
  try {
    window.localStorage.setItem(CONSOLE_KEY, JSON.stringify(layout));
  } catch {
    // Keep the in-memory layout when storage is unavailable.
  }
}

export function loadVisualMode(): VisualStageMode {
  try {
    const raw = window.localStorage.getItem(VISUAL_MODE_KEY);
    if (raw === 'window' || raw === 'hardware') {
      return raw;
    }
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return 'window';
}

export function saveVisualMode(mode: VisualStageMode): void {
  try {
    window.localStorage.setItem(VISUAL_MODE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomPhotoUrl(): string | null {
  try {
    const raw = window.localStorage.getItem(CUSTOM_PHOTO_KEY);
    if (raw && raw.startsWith('data:image/')) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function saveCustomPhotoUrl(dataUrl: string | null): boolean {
  try {
    if (!dataUrl) {
      window.localStorage.removeItem(CUSTOM_PHOTO_KEY);
      return true;
    }
    window.localStorage.setItem(CUSTOM_PHOTO_KEY, dataUrl);
    return true;
  } catch {
    return false;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法解析所选图片，请确认格式为 JPG / PNG / WebP'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('读取图片数据失败'));
      }
    };
    reader.onerror = () => reject(new Error('读取本地图片失败'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses a user-selected local image onto an offscreen canvas (max 1600px)
 * as a clean JPEG DataURL sized safely for localStorage persistence.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawUrl);

  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化图像处理画布');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#0B0C0E';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  // Step down slightly if large high-frequency photo exceeds ~1.1MB base64
  if (dataUrl.length > 1_100_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  }
  return dataUrl;
}
