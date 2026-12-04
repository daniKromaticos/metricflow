// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/sources/acciones-meta-ads", () => ({
  conectarCuentaMetaAds: vi.fn(),
  sincronizarClienteMetaAds: vi.fn(),
}));

import { conectarCuentaMetaAds, sincronizarClienteMetaAds } from "@/lib/sources/acciones-meta-ads";
import type { EstadoConexionMetaAds } from "@/lib/sources/meta-ads-conexion";
import { FormularioMetaAds } from "./formulario-meta-ads";
import { TarjetaMetaAds } from "./tarjeta-meta-ads";

const cuentas = [
  { id: "111", nombre: "Cuenta BECO", moneda: "ARS", negocio: "BECO SA" },
  { id: "222", nombre: "Cuenta Tienda", moneda: "ARS", negocio: null },
];

const conexion: EstadoConexionMetaAds = {
  cuentaId: "111",
  credencial: "agencia",
  habilitada: true,
  ultimaSincronizacion: new Date("2026-11-26T12:00:00Z"),
  ultimoError: null,
  diasGuardados: 60,
  primerDia: "2026-09-27",
  ultimoDia: "2026-11-25",
};

describe("TarjetaMetaAds", () => {
  const pintar = (c: EstadoConexionMetaAds | null) =>
    renderToStaticMarkup(
      <TarjetaMetaAds
        conexion={c}
        nombreCuenta="Cuenta BECO"
        ahora={new Date("2026-11-26T15:00:00Z")}
      >
        {null}
      </TarjetaMetaAds>,
    ).replace(/&nbsp;| /g, " ");

  it("sin conexión muestra Sin conectar", () => {
    expect(pintar(null)).toContain("Sin conectar");
  });

  it("conectada muestra cuenta, sincronización y días", () => {
    const salida = pintar(conexion);
    expect(salida).toContain("Meta Ads");
    expect(salida).toContain("Cuenta BECO (111)");
    expect(salida).toContain("hace 3 horas");
    expect(salida).toContain("60 días");
  });

  it("destaca el último error", () => {
    const salida = pintar({ ...conexion, ultimoError: "Token vencido" });
    expect(salida).toContain('role="alert"');
    expect(salida).toContain("Token vencido");
  });
});

describe("FormularioMetaAds", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  const montar = (extra: Partial<Parameters<typeof FormularioMetaAds>[0]> = {}) =>
    render(
      <FormularioMetaAds
        clientId="c1"
        cuentaActual={null}
        habilitada
        diasGuardados={0}
        cuentas={cuentas}
        errorCuentas={null}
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

  it("si falla el listado (p. ej. falta el token) muestra el mensaje en lugar del selector", () => {
    montar({ cuentas: null, errorCuentas: "Falta el token de Meta" });
    expect(screen.getByRole("alert").textContent).toContain("Falta el token de Meta");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("sincroniza con la acción de Meta, muestra el resultado y refresca", async () => {
    vi.mocked(sincronizarClienteMetaAds).mockResolvedValue({
      ok: true,
      desde: "2026-11-01",
      hasta: "2026-11-25",
      filas: 300,
    });
    montar({ cuentaActual: "111", diasGuardados: 60 });
    fireEvent.click(screen.getByRole("button", { name: /Sincronizar ahora/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("300 filas"));
    expect(sincronizarClienteMetaAds).toHaveBeenCalledWith("c1");
    expect(refresh).toHaveBeenCalled();
  });

  it("cuenta deshabilitada: reactiva la misma cuenta sin confirmar", async () => {
    vi.mocked(conectarCuentaMetaAds).mockResolvedValue({ ok: true, cambio: "reactivada" });
    montar({ cuentaActual: "111", habilitada: false, diasGuardados: 60 });
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("Conexión reactivada"),
    );
    expect(conectarCuentaMetaAds).toHaveBeenCalledWith("c1", "111");
  });

  it("cambiar a otra cuenta con datos pide confirmación", async () => {
    montar({ cuentaActual: "111", habilitada: false, diasGuardados: 60 });
    fireEvent.click(screen.getByRole("combobox"));
    const opcion = await screen.findByRole("option", { name: /Cuenta Tienda · 222/ });
    await new Promise((r) => setTimeout(r, 300)); // base-ui ignora clics justo tras abrir
    fireEvent.pointerDown(opcion, { pointerType: "mouse" });
    fireEvent.mouseDown(opcion);
    fireEvent.pointerUp(opcion, { pointerType: "mouse" });
    fireEvent.mouseUp(opcion);
    fireEvent.click(opcion);
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(conectarCuentaMetaAds).not.toHaveBeenCalled();
  });

  it("la etiqueta del selector es «nombre · negocio · id» y omite el negocio vacío", async () => {
    montar();
    fireEvent.click(screen.getByRole("combobox"));
    expect(await screen.findByRole("option", { name: "Cuenta BECO · BECO SA · 111" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Cuenta Tienda · 222" })).toBeTruthy();
  });
});
