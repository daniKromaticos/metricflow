import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env-public";

/**
 * Cliente de Supabase para el servidor (Server Components, Server Actions, Route Handlers).
 * Solo para Auth: los datos se leen con Drizzle (db/index.ts), nunca con la Data API.
 * Crear uno por request: no reutilizar entre requests.
 */
export async function supabaseServidor() {
  const almacen = await cookies();
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = publicEnv();

  return createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options);
        } catch {
          // Llamado desde un Server Component, que no puede escribir cookies.
          // No pasa nada: proxy.ts refresca la sesión en cada request.
        }
      },
    },
  });
}
