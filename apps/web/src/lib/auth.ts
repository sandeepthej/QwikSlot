import type { UserRole } from '@slotsync/shared';
import { createSupabaseServerClient } from './supabase/server';
import { isSupabaseEnvConfigured } from './utils';

export interface SessionProfile {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
}

export async function getCurrentSessionProfile(): Promise<SessionProfile | null> {
  if (!isSupabaseEnvConfigured()) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) return null;

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, full_name, phone')
      .eq('id', user.id)
      .single();

    if (!profile) return null;

    return {
      id: user.id,
      email: user.email ?? null,
      phone: (profile.phone as string | null) ?? user.phone ?? null,
      fullName: (profile.full_name as string) || 'User',
      role: profile.role as UserRole,
    };
  } catch {
    return null;
  }
}

