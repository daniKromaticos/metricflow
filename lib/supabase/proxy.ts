import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import type { ClaimsSesion } from "@/lib/auth/autorizacion";
import { publicEnv } from "@/lib/env-public";

/**
 * Refresca la sesión de Supabase en cada request (rota el token si expiró) y devuelve
 * la respuesta con las cookies actualizadas y los claims verificados (o null).
 */
export async function actualizarSesion(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = publicEnv();

  const supabase = createServerClient(
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (lista, cabeceras) => {
          for (const { name, value } of lista) request.cookies.set(name, value);
          respuesta = NextResponse.next({ request });
          for (const { name, value, options } of lista) {
            respuesta.cookies.set(name, value, options);
          }
          // Respuestas con cookies de sesión no deben cachearse en CDN.
          for (const [clave, valor] of Object.entries(cabeceras))
            respuesta.headers.set(clave, valor);
        },
      },
    },
  );

  // No meter código entre crear el cliente y getClaims(): es lo que refresca la sesión.
  const { data, error } = await supabase.auth.getClaims();
  const claims: ClaimsSesion | null = error ? null : (data?.claims ?? null);

  return { respuesta, claims };
}
