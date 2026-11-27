import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  allowlistDePrueba,
  claimsDeEnlace,
  claimsValidos,
  formulario,
  Redireccion,
  redireccionDe,
  supabaseFalso,
} from "@/test/auth-mocks";

const estado = vi.hoisted(() => ({
  cliente: null as unknown,
  // Tareas programadas con after(): se ejecutan a mano en los tests.
  despues: [] as (() => Promise<void> | void)[],
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => estado.cliente }));
vi.mock("@/lib/env", () => ({ env: () => ({ ALLOWED_EMAILS: allowlistDePrueba }) }));
vi.mock("@/lib/auth/perfiles", () => ({
  buscarCuenta: async () => ({ emailConfirmado: true, perfil: null }),
  emailConPerfilActivo: async () => false,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redireccion(url);
  },
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (tarea: () => Promise<void> | void) => {
    estado.despues.push(tarea);
  },
}));

const { iniciarSesion, solicitarRecuperacion, confirmarEnlace, cambiarContrasena } =
  await import("./acciones");
const cliente = () => estado.cliente as ReturnType<typeof supabaseFalso>;
const CONTRASENA = "una-contrasena-larga";

beforeEach(() => {
  estado.despues = [];
});

describe("iniciarSesion", () => {
  beforeEach(() => {
    estado.cliente = supabaseFalso(claimsValidos);
  });

  it("con credenciales válidas entra y va al destino interno", async () => {
    const url = await redireccionDe(
      iniciarSesion(
        {},
        formulario({ email: " Ana@Agencia.com ", password: CONTRASENA, next: "/clientes" }),
      ),
    );
    expect(url).toBe("/clientes");
    expect(cliente().auth.signInWithPassword).toHaveBeenCalledWith({
      email: "ana@agencia.com",
      password: CONTRASENA,
    });
  });

  it("un next malicioso termina en la raíz", async () => {
    const url = await redireccionDe(
      iniciarSesion(
        {},
        formulario({ email: "ana@agencia.com", password: CONTRASENA, next: "//evil.com" }),
      ),
    );
    expect(url).toBe("/");
  });

  it("valida los campos sin llamar a Supabase", async () => {
    const r = await iniciarSesion({}, formulario({ email: "x", password: "" }));
    expect(r.campos).toEqual({
      email: "Escribe un email válido.",
      password: "Escribe tu contraseña.",
    });
    expect(cliente().auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("no manda contraseñas gigantes a Supabase", async () => {
    const r = await iniciarSesion(
      {},
      formulario({ email: "ana@agencia.com", password: "a".repeat(10_000) }),
    );
    expect(r.campos?.password).toBeDefined();
    expect(cliente().auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("credenciales incorrectas: mensaje genérico y conserva el email, nunca la contraseña", async () => {
    cliente().auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Invalid login credentials" },
    });
    const r = await iniciarSesion({}, formulario({ email: "ana@agencia.com", password: "mala" }));
    expect(r).toEqual({ error: "Email o contraseña incorrectos.", email: "ana@agencia.com" });
  });

  it("cuenta válida fuera de la allowlist: cierra la sesión con el MISMO mensaje", async () => {
    estado.cliente = supabaseFalso({ ...claimsValidos, email: "intruso@gmail.com" });
    const r = await iniciarSesion(
      {},
      formulario({ email: "intruso@gmail.com", password: CONTRASENA }),
    );
    expect(cliente().auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(r.error).toBe("Email o contraseña incorrectos.");
  });

  it("si no se pueden verificar los claims tras entrar, cierra la sesión", async () => {
    estado.cliente = supabaseFalso(null);
    const r = await iniciarSesion(
      {},
      formulario({ email: "ana@agencia.com", password: CONTRASENA }),
    );
    expect(cliente().auth.signOut).toHaveBeenCalledOnce();
    expect(r.error).toBe("Email o contraseña incorrectos.");
  });
});

describe("solicitarRecuperacion", () => {
  beforeEach(() => {
    estado.cliente = supabaseFalso(null);
  });

  it("para un email del equipo programa el envío después de responder", async () => {
    const r = await solicitarRecuperacion({}, formulario({ email: "Ana@agencia.com" }));
    expect(r.mensaje).toBeDefined();
    // Aún no se envió: va en after(), sin retrasar la respuesta.
    expect(cliente().auth.resetPasswordForEmail).not.toHaveBeenCalled();
    expect(estado.despues).toHaveLength(1);

    await estado.despues[0]!();
    // Sin redirectTo: el enlace lo arma la plantilla de Supabase.
    expect(cliente().auth.resetPasswordForEmail).toHaveBeenCalledWith("ana@agencia.com");
  });

  it("para un email ajeno responde exactamente lo mismo y no envía nada", async () => {
    const delEquipo = await solicitarRecuperacion({}, formulario({ email: "ana@agencia.com" }));
    estado.despues = [];
    const ajeno = await solicitarRecuperacion({}, formulario({ email: "intruso@gmail.com" }));
    expect(ajeno).toEqual(delEquipo);
    // La comprobación del perfil va DESPUÉS de responder (after): su latencia no revela nada.
    expect(estado.despues).toHaveLength(1);
    await estado.despues[0]!();
    expect(cliente().auth.resetPasswordForEmail).not.toHaveBeenCalledWith("intruso@gmail.com");
  });

  it("registra el fallo del envío sin el email", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    cliente().auth.resetPasswordForEmail.mockResolvedValueOnce({
      error: { code: "over_email_send_rate_limit", message: "límite" },
    });
    await solicitarRecuperacion({}, formulario({ email: "ana@agencia.com" }));
    await estado.despues[0]!();
    expect(consola).toHaveBeenCalledOnce();
    expect(JSON.stringify(consola.mock.calls)).not.toContain("ana@agencia.com");
    consola.mockRestore();
  });

  it("valida el email", async () => {
    const r = await solicitarRecuperacion({}, formulario({ email: "no-es-email" }));
    expect(r.campos?.email).toBe("Escribe un email válido.");
  });
});

describe("confirmarEnlace", () => {
  beforeEach(() => {
    estado.cliente = supabaseFalso(claimsDeEnlace());
  });

  it.each([["invite"], ["recovery"]])(
    "%s válido: crea la sesión y va a fijar la contraseña",
    async (tipo) => {
      const url = await redireccionDe(
        confirmarEnlace({}, formulario({ token_hash: "t", type: tipo })),
      );
      expect(cliente().auth.verifyOtp).toHaveBeenCalledWith({ type: tipo, token_hash: "t" });
      expect(url).toBe("/nueva-contrasena");
    },
  );

  it.each([
    [{ type: "invite" }],
    [{ token_hash: "t" }],
    [{ token_hash: "t", type: "magiclink" }],
    [{ token_hash: "t", type: "signup" }],
  ])("enlace incompleto o de un tipo no usado (%o): error sin tocar Supabase", async (datos) => {
    const r = await confirmarEnlace({}, formulario(datos as Record<string, string>));
    expect(r.error).toBeDefined();
    expect(cliente().auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("token inválido o caducado: error", async () => {
    cliente().auth.verifyOtp.mockResolvedValueOnce({ error: { message: "expirado" } });
    const r = await confirmarEnlace({}, formulario({ token_hash: "t", type: "recovery" }));
    expect(r.error).toBe("El enlace no es válido o ya caducó. Pide uno nuevo.");
  });

  it.each([["//evil.com"], ["https://evil.com"], ["/.//evil.com"]])(
    "next malicioso (%s) termina en /nueva-contrasena",
    async (next) => {
      const url = await redireccionDe(
        confirmarEnlace({}, formulario({ token_hash: "t", type: "recovery", next })),
      );
      expect(url).toBe("/nueva-contrasena");
    },
  );

  it("cuenta fuera de la allowlist: cierra la sesión y avisa", async () => {
    estado.cliente = supabaseFalso({ ...claimsDeEnlace(), email: "intruso@gmail.com" });
    const url = await redireccionDe(
      confirmarEnlace({}, formulario({ token_hash: "t", type: "invite" })),
    );
    expect(cliente().auth.signOut).toHaveBeenCalledOnce();
    expect(url).toBe("/login?error=no-autorizado");
  });
});

describe("cambiarContrasena", () => {
  const datosValidos = () => formulario({ password: CONTRASENA, confirmacion: CONTRASENA });

  beforeEach(() => {
    estado.cliente = supabaseFalso(claimsDeEnlace());
  });

  it("sin sesión no toca la contraseña (requireUser redirige)", async () => {
    estado.cliente = supabaseFalso(null);
    expect(await redireccionDe(cambiarContrasena({}, datosValidos()))).toBe("/login");
    expect(cliente().auth.updateUser).not.toHaveBeenCalled();
  });

  it("cuenta fuera de la allowlist: a /auth/salir sin tocar la contraseña", async () => {
    estado.cliente = supabaseFalso({ ...claimsDeEnlace(), email: "intruso@gmail.com" });
    expect(await redireccionDe(cambiarContrasena({}, datosValidos()))).toBe("/auth/salir");
    expect(cliente().auth.updateUser).not.toHaveBeenCalled();
  });

  it("una cookie robada de un login con contraseña y refrescada no puede cambiarla", async () => {
    const ahora = Math.floor(Date.now() / 1000);
    estado.cliente = supabaseFalso({
      ...claimsValidos,
      amr: [
        { method: "password", timestamp: ahora - 7200 },
        { method: "token_refresh", timestamp: ahora },
      ],
    });
    const r = await cambiarContrasena({}, datosValidos());
    expect(r.error).toContain("enlace de correo reciente");
    expect(cliente().auth.updateUser).not.toHaveBeenCalled();
  });

  it("una sesión de login con contraseña (o robada) no puede cambiarla", async () => {
    estado.cliente = supabaseFalso({
      ...claimsValidos,
      amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }],
    });
    const r = await cambiarContrasena({}, datosValidos());
    expect(r.error).toContain("enlace de correo reciente");
    expect(cliente().auth.updateUser).not.toHaveBeenCalled();
  });

  it("un enlace de hace más de 10 minutos ya no sirve", async () => {
    estado.cliente = supabaseFalso(claimsDeEnlace(11 * 60 * 1000));
    const r = await cambiarContrasena({}, datosValidos());
    expect(r.error).toBeDefined();
    expect(cliente().auth.updateUser).not.toHaveBeenCalled();
  });

  it("guarda la contraseña, cierra las demás sesiones y entra a la app", async () => {
    const url = await redireccionDe(cambiarContrasena({}, datosValidos()));
    expect(cliente().auth.updateUser).toHaveBeenCalledWith({ password: CONTRASENA });
    expect(cliente().auth.signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(url).toBe("/");
  });

  it("valida longitud y confirmación antes de llamar a Supabase", async () => {
    const r = await cambiarContrasena({}, formulario({ password: "corta", confirmacion: "otra" }));
    expect(r.campos?.password).toBeDefined();
    expect(cliente().auth.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    ["same_password", "La contraseña nueva debe ser distinta de la anterior."],
    ["reauthentication_needed", "pide un enlace nuevo"],
    ["otro_codigo", "No se pudo guardar la contraseña"],
  ])("traduce el error %s de Supabase", async (code, texto) => {
    cliente().auth.updateUser.mockResolvedValueOnce({ error: { code, message: "x" } });
    const r = await cambiarContrasena({}, datosValidos());
    expect(r.error).toContain(texto);
    expect(cliente().auth.signOut).not.toHaveBeenCalled();
  });
});
