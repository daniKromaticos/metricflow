// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/admin/acciones", () => ({
  invitarUsuarioAccion: vi.fn(),
  actualizarUsuarioAccion: vi.fn(),
  desactivarUsuarioAccion: vi.fn(),
  reactivarUsuarioAccion: vi.fn(),
  reenviarInvitacionAccion: vi.fn(),
  generarEnlaceAccesoAccion: vi.fn(),
}));

import {
  actualizarUsuarioAccion,
  desactivarUsuarioAccion,
  reactivarUsuarioAccion,
  reenviarInvitacionAccion,
  generarEnlaceAccesoAccion,
  invitarUsuarioAccion,
} from "@/lib/admin/acciones";
import type { UsuarioListado } from "@/lib/admin/tipos";
import { DialogoInvitar } from "./dialogo-invitar";
import { FormularioInvitar } from "./formulario-invitar";
import { TablaUsuarios } from "./tabla-usuarios";

const clientes = [{ id: "11111111-1111-4111-8111-111111111111", nombre: "Marca Uno" }];

describe("FormularioInvitar", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  const elegirRol = (nombre: RegExp) =>
    fireEvent.click(screen.getByRole("radio", { name: nombre }));

  it("los campos de cliente solo aparecen con el rol Cliente", () => {
    render(<FormularioInvitar clientes={clientes} />);
    expect(screen.queryByText("Verá el Resumen de su workspace.")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    elegirRol(/Cliente/);
    expect(screen.getByText("Verá el Resumen de su workspace.")).toBeTruthy();
    expect(screen.getByRole("combobox")).toBeTruthy();
    elegirRol(/Admin/);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("ya no hay selector de secciones para el rol Cliente", () => {
    render(<FormularioInvitar clientes={clientes} />);
    elegirRol(/Cliente/);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText("Secciones que puede ver")).toBeNull();
  });

  it("valida: email inválido y cliente sin cliente no llaman a la acción", async () => {
    render(<FormularioInvitar clientes={clientes} />);
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Email inválido");

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "cli@marca.com" } });
    elegirRol(/Cliente/);
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/cliente/i));
    expect(invitarUsuarioAccion).not.toHaveBeenCalled();
  });

  it("rol equipo válido: llama a la acción, avisa y refresca", async () => {
    vi.mocked(invitarUsuarioAccion).mockResolvedValue({
      ok: true,
      correoEnviado: true,
      vinculada: false,
    });
    render(<FormularioInvitar clientes={clientes} />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "Nuevo@Agencia.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Invitación enviada", {
        description: "nuevo@agencia.com",
      }),
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(invitarUsuarioAccion).toHaveBeenCalledWith({
      email: "nuevo@agencia.com",
      rol: "equipo",
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("muestra el error que devuelve el servidor", async () => {
    vi.mocked(invitarUsuarioAccion).mockResolvedValue({
      ok: false,
      mensaje: "Ese email ya tiene acceso.",
    });
    render(<FormularioInvitar clientes={clientes} />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "dup@agencia.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ese email ya tiene acceso."));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("cuenta vinculada: toast que lo dice, sin enlaces ni tokens", async () => {
    vi.mocked(invitarUsuarioAccion).mockResolvedValue({
      ok: true,
      correoEnviado: false,
      vinculada: true,
    });
    render(<FormularioInvitar clientes={clientes} />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "vieja@agencia.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Vinculada a una cuenta existente: no se envió correo",
        expect.objectContaining({ description: expect.stringContaining("vieja@agencia.com") }),
      ),
    );
  });
});

describe("DialogoInvitar", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("el botón abre el modal; Cancelar lo cierra", async () => {
    render(<DialogoInvitar clientes={clientes} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Invitar usuario" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByLabelText("Email")).toBeNull());
  });

  it("tras invitar con éxito se cierra el modal", async () => {
    vi.mocked(invitarUsuarioAccion).mockResolvedValue({
      ok: true,
      correoEnviado: true,
      vinculada: false,
    });
    render(<DialogoInvitar clientes={clientes} />);
    fireEvent.click(screen.getByRole("button", { name: "Invitar usuario" }));
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "nuevo@agencia.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() => expect(screen.queryByLabelText("Email")).toBeNull());
    expect(toast.success).toHaveBeenCalled();
  });

  it("deshabilitado si falta la clave de Supabase", () => {
    render(<DialogoInvitar clientes={clientes} deshabilitado />);
    expect(
      (screen.getByRole("button", { name: "Invitar usuario" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

const base: UsuarioListado = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "ana@agencia.com",
  rol: "equipo",
  clienteId: null,
  clienteNombre: null,
  clientesAdicionales: [],
  secciones: [],
  estado: "activo",
  invitadoPor: "admin@agencia.com",
  esArranque: false,
  ultimaConexion: null,
};

describe("TablaUsuarios", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  const montar = (usuarios: UsuarioListado[], actual = "otro") =>
    render(<TablaUsuarios clientes={clientes} usuarioActualId={actual} usuarios={usuarios} />);

  const abrirMenu = async (email: string) => {
    fireEvent.click(screen.getByRole("button", { name: `Acciones para ${email}` }));
    await screen.findByRole("menu");
  };
  const opciones = () => screen.getAllByRole("menuitem").map((o) => o.textContent);

  it("admin de arranque: sin menú, solo «Solo lectura»; estados con texto", () => {
    montar([
      {
        ...base,
        id: null,
        email: "root@agencia.com",
        rol: "admin",
        invitadoPor: null,
        esArranque: true,
      },
      { ...base, estado: "pendiente" },
      {
        ...base,
        id: "33333333-3333-4333-8333-333333333333",
        email: "baja@agencia.com",
        estado: "desactivado",
      },
    ]);
    expect(screen.queryByRole("button", { name: "Acciones para root@agencia.com" })).toBeNull();
    expect(screen.getByText("Solo lectura")).toBeTruthy();
    expect(screen.getByText("Admin de arranque")).toBeTruthy();
    expect(screen.getByText("Pendiente de aceptar")).toBeTruthy();
    expect(screen.getByText("Desactivado")).toBeTruthy();
  });

  it("usuario cliente con otros clientes: muestra +N y sus nombres", () => {
    montar([
      {
        ...base,
        rol: "cliente",
        clienteId: "11111111-1111-4111-8111-111111111111",
        clienteNombre: "Beco",
        clientesAdicionales: [
          { id: "44444444-4444-4444-8444-444444444444", nombre: "La Internacional" },
          { id: "66666666-6666-4666-8666-666666666666", nombre: "Marca Tres" },
        ],
      },
      { ...base, id: "77777777-7777-4777-8777-777777777777", email: "sin@agencia.com" },
    ]);
    expect(screen.getAllByText("+2")).toHaveLength(1);
    expect(screen.getByText("La Internacional, Marca Tres")).toBeTruthy();
    expect(screen.queryByText(/^\+\d$/, { selector: "span" })?.textContent).toBe("+2");
  });

  it("última conexión: fecha en <time> o «Nunca» si no ha entrado", () => {
    montar([
      { ...base, ultimaConexion: "2026-11-20T15:30:00.000Z" },
      { ...base, id: "55555555-5555-4555-8555-555555555555", email: "nuevo@agencia.com" },
    ]);
    expect(screen.getByText("Última conexión")).toBeTruthy();
    expect(document.querySelector('time[datetime="2026-11-20T15:30:00.000Z"]')).toBeTruthy();
    expect(screen.getByText("Nunca")).toBeTruthy();
  });

  it("la tabla ya no tiene columna de secciones", () => {
    montar([
      {
        ...base,
        id: "44444444-4444-4444-8444-444444444444",
        email: "cli@marca.com",
        rol: "cliente",
        clienteId: clientes[0]!.id,
        clienteNombre: "Marca Uno",
        secciones: ["resumen"],
      },
    ]);
    expect(screen.queryByText("Secciones")).toBeNull();
    expect(screen.queryByText("Todas")).toBeNull();
    expect(screen.getByText("Marca Uno")).toBeTruthy();
  });

  it("menú de un usuario activo: sin Reactivar ni Reenviar; Desactivar al final", async () => {
    montar([base]);
    await abrirMenu(base.email);
    expect(opciones()).toEqual(["Editar permisos", "Generar enlace de acceso", "Desactivar"]);
  });

  it("menú de un pendiente incluye Reenviar invitación", async () => {
    montar([{ ...base, estado: "pendiente" }]);
    await abrirMenu(base.email);
    expect(opciones()).toEqual([
      "Editar permisos",
      "Generar enlace de acceso",
      "Reenviar invitación",
      "Desactivar",
    ]);
  });

  it("menú de un desactivado: Reactivar y sin enlace ni Desactivar", async () => {
    montar([{ ...base, estado: "desactivado" }]);
    await abrirMenu(base.email);
    expect(opciones()).toEqual(["Editar permisos", "Reactivar"]);
  });

  it("al admin actual no se le ofrece Desactivar", async () => {
    montar([{ ...base, rol: "admin" }], base.id!);
    await abrirMenu(base.email);
    expect(opciones()).toEqual(["Editar permisos", "Generar enlace de acceso"]);
  });

  it("Desactivar pide confirmación antes de llamar a la acción", async () => {
    vi.mocked(desactivarUsuarioAccion).mockResolvedValue({ ok: true });
    montar([base]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Desactivar" }));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(desactivarUsuarioAccion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(desactivarUsuarioAccion).toHaveBeenCalledWith(base.id));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Usuario desactivado", {
        description: base.email,
      }),
    );
  });

  it("Reactivar y Reenviar invitación llaman a su acción", async () => {
    vi.mocked(reactivarUsuarioAccion).mockResolvedValue({ ok: true });
    vi.mocked(reenviarInvitacionAccion).mockResolvedValue({ ok: true });
    const { unmount } = montar([{ ...base, estado: "desactivado" }]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Reactivar" }));
    await waitFor(() => expect(reactivarUsuarioAccion).toHaveBeenCalledWith(base.id));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Usuario activado", { description: base.email }),
    );
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    montar([{ ...base, estado: "pendiente" }]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Reenviar invitación" }));
    await waitFor(() => expect(reenviarInvitacionAccion).toHaveBeenCalledWith(base.id));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Invitación reenviada", {
        description: base.email,
      }),
    );
  });

  it("si la acción falla, toast de error con su mensaje y nada en la tabla", async () => {
    vi.mocked(reenviarInvitacionAccion).mockResolvedValue({
      ok: false,
      mensaje: "Esa persona ya aceptó la invitación.",
    });
    montar([{ ...base, estado: "pendiente" }]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Reenviar invitación" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esa persona ya aceptó la invitación."),
    );
    expect(document.body.textContent).not.toContain("ya aceptó");
  });

  it("Guardar permisos: toast de éxito; error del servidor: toast de error", async () => {
    vi.mocked(actualizarUsuarioAccion).mockResolvedValueOnce({ ok: false, mensaje: "Fallo X" });
    vi.mocked(actualizarUsuarioAccion).mockResolvedValueOnce({ ok: true });
    montar([base]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar permisos" }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Fallo X"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Permisos actualizados", {
        description: base.email,
      }),
    );
  });

  it("Editar permisos abre el diálogo de edición", async () => {
    montar([base]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar permisos" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeTruthy();
  });

  it("Generar enlace de acceso: muestra el enlace una vez y lo borra al cerrar", async () => {
    vi.mocked(generarEnlaceAccesoAccion).mockResolvedValue({
      ok: true,
      enlace: "https://app.test/confirmar?token_hash=abc&type=invite",
      tipo: "invite",
      caducaEnHoras: 24,
    });
    montar([base]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Generar enlace de acceso" }));
    const campo = (await screen.findByLabelText("Enlace generado")) as HTMLInputElement;
    expect(campo.value).toContain("token_hash=abc");
    expect(campo.readOnly).toBe(true);
    expect(screen.getByText(/permite entrar como ana@agencia.com/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByLabelText("Enlace generado")).toBeNull());
    expect(document.body.innerHTML).not.toContain("token_hash=abc");
  });

  it("si falla la generación muestra el error bajo la fila y no abre el diálogo", async () => {
    vi.mocked(generarEnlaceAccesoAccion).mockResolvedValue({
      ok: false,
      mensaje: "No tienes permiso.",
    });
    montar([base]);
    await abrirMenu(base.email);
    fireEvent.click(screen.getByRole("menuitem", { name: "Generar enlace de acceso" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No tienes permiso."));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByLabelText("Enlace generado")).toBeNull();
  });
});
