const SAFE_RELATIVE = /^\/(?:api\/uploads|materials)\/[A-Za-z0-9._/-]+$/;

/**
 * Problem material URLs are rendered in student screens. Accept only remote
 * https resources and the app's own upload/material routes. `data:`, `blob:`,
 * `javascript:` and traversal paths are deliberately rejected.
 */
export function isAllowedMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes('..')) return false;
  if (/^https:\/\//i.test(trimmed)) return true;
  return SAFE_RELATIVE.test(trimmed);
}

export function mediaUrlKind(url: string): 'remote' | 'upload' | 'material' | null {
  const trimmed = url.trim();
  if (/^https:\/\//i.test(trimmed)) return 'remote';
  if (/^\/api\/uploads\/[A-Za-z0-9._-]+$/.test(trimmed)) return 'upload';
  if (/^\/materials\/[A-Za-z0-9._/-]+$/.test(trimmed)) return 'material';
  return null;
}
