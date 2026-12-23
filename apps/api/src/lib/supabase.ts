import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '@slotsync/shared';
import type { AppConfig } from '../config.js';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  fullName: string;
}

export interface AuthVerifier {
  verifyToken(accessToken: string): Promise<AuthenticatedUser | null>;
}

/**
 * Server-only Supabase admin client.
 * The service-role key MUST NEVER be imported or bundled in apps/web.
 */
export function createServiceSupabaseClient(config: AppConfig): SupabaseClient {
  return createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createSupabaseAuthVerifier(client: SupabaseClient): AuthVerifier {
  return {
    async verifyToken(accessToken: string): Promise<AuthenticatedUser | null> {
      const { data: userResult, error: userError } = await client.auth.getUser(accessToken);
      if (userError || !userResult.user) {
        return null;
      }

      const user = userResult.user;
      const { data: profile, error: profileError } = await client
        .from('profiles')
        .select('role, full_name, phone')
        .eq('id', user.id)
        .single();

      if (profileError || !profile) {
        return null;
      }

      return {
        id: user.id,
        email: user.email ?? null,
        phone: (profile.phone as string | null) ?? user.phone ?? null,
        role: profile.role as UserRole,
        fullName: (profile.full_name as string) ?? '',
      };
    },
  };
}

