import { EdgeFunctionError } from '@/lib/edge-functions';
import { normalizeAppError } from '@/lib/service-result';
import { supabase } from '@/lib/supabase';

export const RESIDENT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidResidentEmail(email: string): boolean {
  return RESIDENT_EMAIL_REGEX.test(email.trim().toLowerCase());
}

export function generateRandomPassword(length = 8): string {
  const chars =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
  let res = '';
  for (let i = 0; i < length; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

export function parseOptionalRupeesToPaise(
  raw: string
): { valid: boolean; paise?: number } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, paise: undefined };
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false };
  }
  return { valid: true, paise: Math.round(num * 100) };
}

export function parseRupeesToPaiseOrZero(
  raw: string
): { valid: boolean; paise: number } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, paise: 0 };
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, paise: 0 };
  }
  return { valid: true, paise: Math.round(num * 100) };
}

export function paiseToRupeesInput(paise: number): string {
  if (!Number.isFinite(paise) || paise <= 0) return '';
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

export function isMissingColumnError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

export async function persistExtendedResidentFields(
  residentId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const entries = Object.entries(fields).filter(
    ([, val]) => val !== undefined
  );
  if (entries.length === 0) return;

  const fullPayload = Object.fromEntries(entries);
  try {
    const { error } = await supabase
      .from('residents')
      .update(fullPayload)
      .eq('id', residentId);

    if (!error) return;
    if (!isMissingColumnError(error)) {
      console.warn(
        '[AddResident] Non-fatal extended fields update error:',
        error.message
      );
      return;
    }

    // Fallback: apply each field independently so existing columns (e.g. monthly_rent_paise) still persist
    for (const [key, value] of entries) {
      try {
        await supabase
          .from('residents')
          .update({ [key]: value })
          .eq('id', residentId);
      } catch {
        // Ignore missing columns on older schemas
      }
    }
  } catch {
    // Non-fatal best-effort persistence
  }
}

export function formatCreateResidentError(
  err: unknown,
  trimmedEmail: string
): string {
  if (err instanceof EdgeFunctionError) {
    if (err.status === 409) {
      return err.code === 'DUPLICATE_RESIDENT' && err.message
        ? err.message
        : `A resident or account with email "${trimmedEmail}" already exists.`;
    }
    if (err.status === 400) {
      return err.message && !err.message.startsWith('Request failed (HTTP')
        ? err.message
        : 'Invalid resident details provided (400).';
    }
    if (err.status === 404) {
      return 'The resident setup service is currently unavailable. Please contact support.';
    }
    if (!err.status) {
      return (
        err.message ||
        'Network error. Please check your connection and try again.'
      );
    }
    return err.message || 'Failed to create resident.';
  }

  const normalized = normalizeAppError(err, 'Failed to create resident.');
  return normalized.isNetworkError
    ? normalized.message ||
        'Network error. Please check your connection and try again.'
    : normalized.message;
}
