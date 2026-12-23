import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';

export const PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const PUBLIC_API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function isSupabaseEnvConfigured(): boolean {
  return (
    Boolean(PUBLIC_SUPABASE_URL) &&
    Boolean(PUBLIC_SUPABASE_ANON_KEY) &&
    !PUBLIC_SUPABASE_ANON_KEY.startsWith('replace-with-')
  );
}

