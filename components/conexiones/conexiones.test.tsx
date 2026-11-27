// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/sources/acciones-ga4", () => ({
  conectarPropiedadGa4: vi.fn(),
  sincronizarClienteGa4: vi.fn(),
}));

import type { EstadoConexionGa4 } from "@/lib/sources/ga4-conexion";
import { conectarPropiedadGa4, sincronizarClienteGa4 } from "@/lib/sources/acciones-ga4";
import { FormularioGa4 } from "./formulario-ga4";
import { TarjetaGa4 } from "./tarjeta-ga4";

const propiedades = [
  { id: "123", nombre: "Sitio web", cuenta: "Cuenta Beco" },
  { id: "456", nombre: "Tienda", cuenta: "Cuenta Beco" },
];

const conexion: EstadoConexionGa4 = {
  propiedadId: "123",
  habilitada: true,
  ultimaSincronizacion: new Date("2026-11-26T12:00:00Z"),
  ultimoError: null,
  diasGuardados: 90,
  primerDia: "2026-08-28",
  ultimoDia: "2026-11-25",
};

const tarjeta = (c: EstadoConexionGa4 | null) =>
  renderToStaticMarkup(
    <TarjetaGa4 conexion={c} nombrePropiedad="Sitio web" ahora={new Date("2026-11-26T15:00:00Z")}>
      {null}
    </TarjetaGa4>,
  ).replace(/&nbsp;| /g, " ");

describe("TarjetaGa4", () => {
  it("sin conexión muestra Sin conectar", () => {
    expect(tarjeta(null)).toContain("Sin conectar");
  });

  it("conectada muestra propiedad, sincronización relativa y rango de días", () => {
    const salida = tarjeta(conexion);
    expect(salida).toContain("Sitio web (123)");
    expect(salida).toContain("hace 3 horas");
    expect(salida).toContain("90 días");
  });

  it("destaca el último error", () => {
    const salida = tarjeta({ ...conexion, ultimoError: "Sin permiso sobre la propiedad" });
    expect(salida).toContain('role="alert"');
    expect(salida).toContain("Sin permiso sobre la propiedad");
  });
});

describe("FormularioGa4", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  const montar = (extra: Partial<Parameters<typeof FormularioGa4>[0]> = {}) =>
    render(
      <FormularioGa4
        clientId="c1"
        propiedadActual={null}
        habilitada
        diasGuardados={0}
        propiedades={propiedades}
        errorPropiedades={null}
        {...extra}
      />,
    );

  it("sin conexión deshabilita Sincronizar y Conectar", () => {
    montar();
    expect(screen.getByRole("button", { name: /Sincronizar ahora/ })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: "Conectar" })).toHaveProperty("disabled", true);
  });

  it("si fallan las propiedades muestra el mensaje en lugar del selector", () => {
    montar({ propiedades: null, errorPropiedades: "Sin acceso a Google Analytics" });
    expect(screen.getByRole("alert").textContent).toContain("Sin acceso a Google Analytics");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("sincroniza, muestra el resultado y refresca", async () => {
    vi.mocked(sincronizarClienteGa4).mockResolvedValue({
      ok: true,
      desde: "2026-11-01",
      hasta: "2026-11-25",
      filas: 1200,
    });
    montar({ propiedadActual: "123", diasGuardados: 90 });
    fireEvent.click(screen.getByRole("button", { name: /Sincronizar ahora/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("1.200 filas"));
    expect(sincronizarClienteGa4).toHaveBeenCalledWith("c1");
    expect(refresh).toHaveBeenCalled();
  });

  it("si la sincronización falla muestra el mensaje de error", async () => {
    vi.mocked(sincronizarClienteGa4).mockResolvedValue({ ok: false, mensaje: "Cuota agotada" });
    montar({ propiedadActual: "123", diasGuardados: 90 });
    fireEvent.click(screen.getByRole("button", { name: /Sincronizar ahora/ }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Cuota agotada"));
  });

  it("fuente deshabilitada: no sincroniza y reactiva la misma propiedad sin confirmar", async () => {
    vi.mocked(conectarPropiedadGa4).mockResolvedValue({ ok: true, cambio: "reactivada" });
    montar({ propiedadActual: "123", habilitada: false, diasGuardados: 90 });
    expect(screen.getByRole("button", { name: /Sincronizar ahora/ })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Conexión reactivada. Sincroniza para traer los datos.",
      ),
    );
    expect(conectarPropiedadGa4).toHaveBeenCalledWith("c1", "123");
  });

  it("fuente deshabilitada con datos: cambiar a otra propiedad pide confirmación", async () => {
    montar({ propiedadActual: "123", habilitada: false, diasGuardados: 90 });
    fireEvent.click(screen.getByRole("combobox"));
    const opcion = await screen.findByRole("option", { name: /Tienda/ });
    await new Promise((r) => setTimeout(r, 300)); // base-ui ignora clics justo tras abrir
    fireEvent.pointerDown(opcion, { pointerType: "mouse" });
    fireEvent.mouseDown(opcion);
    fireEvent.pointerUp(opcion, { pointerType: "mouse" });
    fireEvent.mouseUp(opcion);
    fireEvent.click(opcion);
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(conectarPropiedadGa4).not.toHaveBeenCalled();
  });
});
