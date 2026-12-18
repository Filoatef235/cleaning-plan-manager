import { File, UploadType } from 'expo-file-system';

export type ApiErrorShape = { statusCode: number; error: string; message: string };

export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly error: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string | null;
  body?: unknown;
  headers?: Record<string, string>;
};

export function getApiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (!value) throw new Error('Set EXPO_PUBLIC_API_URL in mobile/.env before starting Expo.');
  return value;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const hasBody = options.body !== undefined;
  if (hasBody) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const shape = payload as Partial<ApiErrorShape> | null;
    throw new ApiError(
      response.status,
      shape?.error ?? 'Request Failed',
      shape?.message ?? 'The request could not be completed.',
    );
  }
  return payload as T;
}

export async function apiUploadFile(path: string, uri: string, token: string, mimeType: string): Promise<void> {
  const response = await new File(uri).upload(`${getApiBaseUrl()}${path}`, {
    httpMethod: 'POST',
    uploadType: UploadType.MULTIPART,
    fieldName: 'photo',
    mimeType,
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  let payload: unknown = null;
  try { payload = JSON.parse(response.body); } catch {}
  if (response.status < 200 || response.status >= 300) {
    const shape = payload as Partial<ApiErrorShape> | null;
    throw new ApiError(
      response.status,
      shape?.error ?? 'Request Failed',
      shape?.message ?? 'The request could not be completed.',
    );
  }
}
