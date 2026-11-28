import "server-only";

import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { publicEnv } from "@/lib/env-public";

/** Falta configurar la clave secreta de Supabase. */
export class SinClaveAdmin extends Error {
  constructor() {
    super(
      "Falta configurar SUPABASE_SECRET_KEY: el panel de administración la necesita para invitar usuarios.",
    );
    this.name = "SinClaveAdmin";
  }
}

/**
 * Cliente de Supabase con la clave secreta: API de administración de Auth (invitar,
 * banear). Salta TODO permiso, así que:
 * - Solo se usa desde lib/admin/ y SOLO después de requireAdmin().
 * - Nunca persiste sesión ni lee cookies (no actúa como el usuario).
 * - Los datos se siguen leyendo con Drizzle, no con este cliente.
 */
export function supabaseAdmin() {
  const clave = env().SUPABASE_SECRET_KEY;
  if (!clave) throw new SinClaveAdmin();
  return createClient(publicEnv().NEXT_PUBLIC_SUPABASE_URL, clave, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
