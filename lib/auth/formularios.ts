import { z } from "zod";

/** Estado que devuelven las Server Actions de auth a los formularios (useActionState). */
export type EstadoFormulario = {
  /** Error general, ya redactado para el usuario. Nunca revela si un email existe. */
  error?: string;
  /** Confirmación (p. ej. "te enviamos un correo"). */
  mensaje?: string;
  /** Errores por campo. */
  campos?: Partial<Record<"email" | "password" | "confirmacion", string>>;
  /** Email a reescribir en el formulario tras un error (nunca la contraseña). */
  email?: string;
};

export const estadoInicial: EstadoFormulario = {};

/** Supabase permite configurar el mínimo; este es el de la app (ver DECISIONES). */
export const LONGITUD_MINIMA_CONTRASENA = 12;

const email = z
  .string({ error: "Escribe tu email." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Escribe un email válido." }));

export const esquemaInicioSesion = z.object({
  email,
  // Sin reglas de formato al entrar: solo que no esté vacía (las reglas valen al crearla).
  // Tope para no mandar cuerpos enormes a bcrypt.
  password: z
    .string({ error: "Escribe tu contraseña." })
    .min(1, "Escribe tu contraseña.")
    .max(256, "Email o contraseña incorrectos."),
});

export const esquemaRecuperacion = z.object({ email });

export const TIPOS_ENLACE = ["invite", "recovery"] as const;

/** Enlace de los correos de Supabase (plantillas "Invite user" y "Reset password"). */
export const esquemaEnlace = z.object({
  token_hash: z.string().min(1).max(512),
  type: z.enum(TIPOS_ENLACE),
  next: z.string().optional(),
});

export const esquemaNuevaContrasena = z
  .object({
    password: z
      .string({ error: "Escribe una contraseña." })
      .min(
        LONGITUD_MINIMA_CONTRASENA,
        `La contraseña debe tener al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres.`,
      )
      // bcrypt trunca en 72 BYTES (no caracteres): con tildes o emojis se llega antes.
      .refine((valor) => new TextEncoder().encode(valor).length <= 72, {
        message: "La contraseña es demasiado larga (máximo 72 bytes; las tildes cuentan doble).",
      }),
    confirmacion: z.string({ error: "Repite la contraseña." }),
  })
  .refine((datos) => datos.password === datos.confirmacion, {
    path: ["confirmacion"],
    message: "Las contraseñas no coinciden.",
  });

/** Pasa un ZodError a errores por campo (el primero de cada campo). */
export function erroresPorCampo(error: z.ZodError): EstadoFormulario["campos"] {
  const campos: NonNullable<EstadoFormulario["campos"]> = {};
  for (const issue of error.issues) {
    const campo = issue.path[0];
    if ((campo === "email" || campo === "password" || campo === "confirmacion") && !campos[campo]) {
      campos[campo] = issue.message;
    }
  }
  return campos;
}

/** Lee un FormData como objeto plano de strings (los File se ignoran). */
export function leerFormulario(formData: FormData): Record<string, string | undefined> {
  const datos: Record<string, string | undefined> = {};
  for (const [clave, valor] of formData.entries()) {
    if (typeof valor === "string") datos[clave] = valor;
  }
  return datos;
}
