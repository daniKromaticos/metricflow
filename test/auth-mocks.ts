import { vi } from "vitest";
import type { ClaimsSesion } from "@/lib/auth/autorizacion";

/** Claims de un miembro válido del equipo (ver allowlistDePrueba). */
export const claimsValidos: ClaimsSesion = {
  sub: "u1",
  email: "ana@agencia.com",
  app_metadata: { provider: "email", providers: ["email"] },
};

export const allowlistDePrueba = ["ana@agencia.com"];

/** Sesión recién creada desde un enlace de correo (puede fijar la contraseña). */
export const claimsDeEnlace = (hace = 0): ClaimsSesion => ({
  ...claimsValidos,
  amr: [{ method: "otp", timestamp: Math.floor((Date.now() - hace) / 1000) }],
});

type ResultadoAuth = { error: { code?: string; message: string } | null };

/**
 * Cliente de Supabase falso con lo que usa la app (solo Auth).
 * `claims` es la sesión que devuelve getClaims() (null = sin sesión).
 */
export function supabaseFalso(claims: ClaimsSesion | null) {
  return {
    auth: {
      getClaims: vi.fn(async () =>
        claims ? { data: { claims }, error: null } : { data: null, error: new Error("sin sesión") },
      ),
      signInWithPassword: vi.fn<
        (credenciales: { email: string; password: string }) => Promise<{
          data: { session: object | null };
          error: { message: string } | null;
        }>
      >(async () => ({ data: { session: {} }, error: null })),
      verifyOtp: vi.fn<(params: { type: string; token_hash: string }) => Promise<ResultadoAuth>>(
        async () => ({ error: null }),
      ),
      resetPasswordForEmail: vi.fn<
        (email: string, opciones?: { redirectTo?: string }) => Promise<ResultadoAuth>
      >(async () => ({ error: null })),
      updateUser: vi.fn<(datos: { password: string }) => Promise<ResultadoAuth>>(async () => ({
        error: null,
      })),
      signOut: vi.fn<(opciones?: { scope?: string }) => Promise<ResultadoAuth>>(async () => ({
        error: null,
      })),
    },
  };
}

/** `redirect()` de Next lanza; aquí lanza un error con la URL para poder afirmarla. */
export class Redireccion extends Error {
  constructor(readonly url: string) {
    super(`REDIRECT ${url}`);
  }
}

/** Ejecuta algo que debe redirigir y devuelve la URL de destino. */
export async function redireccionDe(promesa: Promise<unknown>): Promise<string> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof Redireccion) return error.url;
    throw error;
  }
  throw new Error("se esperaba una redirección");
}

/** Crea un FormData a partir de un objeto. */
export function formulario(datos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [clave, valor] of Object.entries(datos)) fd.set(clave, valor);
  return fd;
}
