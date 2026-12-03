import type { ApiErrorBody } from '../../shared/contracts';
import { firebaseAppCheckToken, signOutFirebase } from './firebase';

const TOKEN_KEY = 'mri.token';
const ROLE_KEY = 'mri.role';
/**
 * Cloud Run treats an `Authorization` header as its own IAM credential and
 * rejects Firebase ID tokens before the function runs. The app uses a custom
 * header so Hosting rewrites stay public while API auth remains explicit.
 */
const AUTH_HEADER = 'x-mri-authorization';

export type Role = 'student' | 'teacher';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public retryable = false,
    public requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRole(): Role | null {
  try {
    const role = localStorage.getItem(ROLE_KEY);
    return role === 'student' || role === 'teacher' ? role : null;
  } catch {
    return null;
  }
}

export function setSession(token: string, role: Role): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(ROLE_KEY, role);
  } catch {
    // Private browsing can block storage. The app still works for this page.
  }
  window.dispatchEvent(new Event('mri:auth'));
}

export function clearSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ROLE_KEY);
    sessionStorage.removeItem('mri.classFilter');
  } catch {
    // ignore
  }
  void signOutFirebase();
  window.dispatchEvent(new Event('mri:auth'));
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = options.token === undefined ? getToken() : options.token;
  if (token) headers[AUTH_HEADER] = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const appCheckToken = await firebaseAppCheckToken();
  if (appCheckToken) headers['x-firebase-appcheck'] = appCheckToken;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(
      'NETWORK',
      '연구소 서버에 연결하지 못했어요. 개발 서버가 켜져 있는지 확인해 주세요.',
      0,
      true,
    );
  }

  if (!response.ok) {
    let body: ApiErrorBody | null = null;
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = null;
    }
    if (response.status === 401) clearSession();
    throw new ApiError(
      body?.error?.code ?? 'REQUEST_FAILED',
      body?.error?.message ?? '요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      response.status,
      body?.error?.retryable ?? response.status >= 500,
      body?.error?.requestId,
    );
  }

  return (await response.json()) as T;
}

export async function apiBlob(path: string): Promise<Blob> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers[AUTH_HEADER] = `Bearer ${token}`;
  const appCheckToken = await firebaseAppCheckToken();
  if (appCheckToken) headers['x-firebase-appcheck'] = appCheckToken;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { headers });
  } catch {
    throw new ApiError('NETWORK', '연구소 서버에 연결하지 못했어요.', 0, true);
  }
  if (!response.ok) {
    if (response.status === 401) clearSession();
    throw new ApiError('DOWNLOAD_FAILED', '파일을 내려받지 못했어요.', response.status);
  }
  return response.blob();
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface UploadedImage {
  upload: {
    id: string;
    url: string;
    contentType: string;
    size: number;
    filename: string;
  };
}

const UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_FILE_BYTES = 1_200_000;
const MAX_UPLOAD_DIMENSION = 1600;

async function shrinkImage(file: File): Promise<File> {
  if (file.size <= MAX_UPLOAD_FILE_BYTES) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('이미지를 읽지 못했어요. PNG·JPEG·WebP 파일인지 확인해 주세요.');
  }
  const scale = Math.min(
    1,
    MAX_UPLOAD_DIMENSION / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new Error('이미지를 줄이지 못했어요.');
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/webp', 0.82);
  });
  if (!blob) throw new Error('이미지를 줄이지 못했어요.');
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'problem-image';
  return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
}

export async function uploadProblemImage(file: File): Promise<UploadedImage> {
  if (!UPLOAD_TYPES.has(file.type)) {
    throw new ApiError(
      'INVALID_IMAGE',
      'PNG·JPEG·WebP 이미지만 올릴 수 있어요.',
      400,
    );
  }
  const prepared = await shrinkImage(file);
  if (prepared.size > 3 * 1024 * 1024) {
    throw new ApiError('IMAGE_TOO_LARGE', '이미지는 3MB 이하로 올려 주세요.', 413);
  }
  const headers: Record<string, string> = {
    'Content-Type': prepared.type,
    'x-mri-filename': encodeURIComponent(prepared.name),
  };
  const token = getToken();
  if (token) headers[AUTH_HEADER] = `Bearer ${token}`;
  const appCheckToken = await firebaseAppCheckToken();
  if (appCheckToken) headers['x-firebase-appcheck'] = appCheckToken;

  let response: Response;
  try {
    response = await fetch('/api/teacher/uploads', {
      method: 'POST',
      headers,
      body: prepared,
    });
  } catch {
    throw new ApiError(
      'NETWORK',
      '연구소 서버에 연결하지 못했어요. 개발 서버가 켜져 있는지 확인해 주세요.',
      0,
      true,
    );
  }
  if (!response.ok) {
    let body: ApiErrorBody | null = null;
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = null;
    }
    if (response.status === 401) clearSession();
    throw new ApiError(
      body?.error?.code ?? 'UPLOAD_FAILED',
      body?.error?.message ?? '이미지를 올리지 못했어요.',
      response.status,
      body?.error?.retryable ?? response.status >= 500,
      body?.error?.requestId,
    );
  }
  return (await response.json()) as UploadedImage;
}
