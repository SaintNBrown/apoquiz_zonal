import type { Mode } from './types';

export interface FieldError { field: string; message: string }

const LETTERS = /^[\p{L}][\p{L}'’.\-]*$/u;

export function codeError(label: string, len: number, raw: string): string | null {
  const v = raw.trim();
  if (!v) return `Enter the ${len}-character ${label}.`;
  if (!/^[A-Za-z0-9]+$/.test(v)) return `The ${label} uses only letters and numbers. Remove spaces and symbols.`;
  if (v.length !== len) return `The ${label} has ${len} characters. You entered ${v.length}.`;
  return null;
}

export function nameError(raw: string): string | null {
  const v = raw.trim().replace(/\s+/g, ' ');
  if (!v) return 'Enter your full name.';
  if (v.length > 60) return 'Your name is too long (60 characters at most).';
  const parts = v.split(' ');
  if (parts.length < 2) return `Enter your first and last name. “${parts[0]}” is only one name. Add your surname, for example Chiamaka Okonkwo.`;
  if (!parts.every((p) => LETTERS.test(p))) return 'Names can only contain letters, hyphens, apostrophes and full stops. Remove any numbers or symbols.';
  return null;
}

export function phoneError(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Enter your phone number, for example 0803 123 4567.';
  if (!/^\+?[\d\s-]+$/.test(v)) return 'A phone number can only contain digits, spaces and a + at the start. Remove letters and symbols.';
  const digits = v.replace(/\D/g, '');
  if (digits.length < 10) return `That phone number is too short: ${digits.length} digits. Enter at least 10, for example 0803 123 4567.`;
  if (digits.length > 14) return `That phone number is too long: ${digits.length} digits. Enter 14 digits at most.`;
  return null;
}

export function dobError(raw: string, now = new Date()): string | null {
  if (!raw) return 'Enter your date of birth.';
  const d = new Date(raw + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return 'That isn’t a valid date. Use the date picker, or type day, month and year.';
  if (d > now) return 'Your date of birth can’t be in the future.';
  if (now.getFullYear() - d.getFullYear() > 120) return 'That date is more than 120 years ago. Please check the year.';
  return null;
}

/** Same rules on the phone and on the server. The zone is only needed in zone based sessions. */
export function validateAudience(i: { code: string; fullName: string; zoneId: string; phone: string; dob: string }, mode: Mode | null): FieldError[] {
  const out: FieldError[] = [];
  const add = (field: string, message: string | null) => { if (message) out.push({ field, message }); };
  add('code', codeError('session code', 6, i.code));
  add('fullName', nameError(i.fullName));
  if (mode !== 'participants' && !i.zoneId) add('zoneId', 'Choose your zone from the list.');
  add('phone', phoneError(i.phone));
  add('dob', dobError(i.dob));
  return out;
}
