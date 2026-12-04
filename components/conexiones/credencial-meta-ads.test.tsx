// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/sources/acciones-meta-ads", () => ({
  conectarCuentaMetaAds: vi.fn(),
  sincronizarClienteMetaAds: vi.fn(),
  verificarCredencialMetaAds: vi.fn(),
  listarCuentasMetaAdsDeCliente: vi.fn(),
}));

import {
  conectarCuentaMetaAds,
  listarCuentasMetaAdsDeCliente,
  verificarCredencialMetaAds,
} from "@/lib/sources/acciones-meta-ads";
import type { EstadoConexionMetaAds } from "@/lib/sources/meta-ads-conexion";
import { FormularioMetaAds } from "./formulario-meta-ads";
import { TarjetaMetaAds } from "./tarjeta-meta-ads";

const cuentas = [
  { id: "111", nombre: "Cuenta BECO", moneda: "ARS", negocio: null },
  { id: "222", nombre: "Cuenta Tienda", moneda: "ARS", negocio: null },
];

const conexion: EstadoConexionMetaAds = {
  cuentaId: "111",
  credencial: "cliente",
  habilitada: true,
  ultimaSincronizacion: null,
  ultimoError: null,
  diasGuardados: 0,
  primerDia: null,
  ultimoDia: null,
};

describe("TarjetaMetaAds: origen de la credencial", () => {
  const pintar = (c: EstadoConexionMetaAds) =>
    renderToStaticMarkup(
      <TarjetaMetaAds conexion={c} nombreCuenta={null} ahora={new Date()}>
        {null}
      </TarjetaMetaAds>,
    );

  it("muestra el badge según la credencial", () => {
    expect(pintar(conexion)).toContain("Token propio del cliente");
    expect(pintar({ ...conexion, credencial: "agencia" })).toContain(
      "Usuario del sistema de la agencia",
    );
  });
});

describe("FormularioMetaAds: credencial propia del cliente", () => {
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

  it("el selector muestra u oculta los campos del token", () => {
    montar();
    expect(screen.queryByLabelText("Token de acceso")).toBeNull();
    fireEvent.click(screen.getByLabelText("Token propio del cliente"));
    const token = screen.getByLabelText("Token de acceso") as HTMLInputElement;
    expect(token.type).toBe("password");
    expect(token.autocomplete).toBe("off");
    expect(screen.getByLabelText("Secreto de la app (opcional)")).toBeTruthy();
    expect(screen.getByText("Solo si la app del cliente exige appsecret_proof")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Usuario del sistema de la agencia"));
    expect(screen.queryByLabelText("Token de acceso")).toBeNull();
  });

  it("verificar, elegir y conectar llama con la credencial y vacía los campos", async () => {
    vi.mocked(verificarCredencialMetaAds).mockResolvedValue({ ok: true, cuentas });
    vi.mocked(conectarCuentaMetaAds).mockResolvedValue({ ok: true, cambio: "nueva" });
    montar();
    fireEvent.click(screen.getByLabelText("Token propio del cliente"));
    fireEvent.change(screen.getByLabelText("Token de acceso"), { target: { value: "tok" } });
    fireEvent.change(screen.getByLabelText("Secreto de la app (opcional)"), {
      target: { value: "sec" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verificar token" }));
    await screen.findByLabelText("Cuenta publicitaria de Meta");
    expect(verificarCredencialMetaAds).toHaveBeenCalledWith({ token: "tok", appSecret: "sec" });

    fireEvent.change(screen.getByLabelText("Cuenta publicitaria de Meta"), {
      target: { value: "222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(conectarCuentaMetaAds).toHaveBeenCalledWith("c1", "222", {
      token: "tok",
      appSecret: "sec",
    });
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByDisplayValue("tok")).toBeNull();
    expect(screen.queryByDisplayValue("sec")).toBeNull();
  });

  it("si verificar falla muestra el mensaje tal cual", async () => {
    vi.mocked(verificarCredencialMetaAds).mockResolvedValue({
      ok: false,
      mensaje: "Token inválido",
    });
    montar();
    fireEvent.click(screen.getByLabelText("Token propio del cliente"));
    fireEvent.change(screen.getByLabelText("Token de acceso"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Verificar token" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Token inválido");
  });

  it("conectada con token propio: «Usar la credencial de la agencia» llama con agencia tras confirmar", async () => {
    vi.mocked(conectarCuentaMetaAds).mockResolvedValue({ ok: true, cambio: "sin_cambios" });
    montar({ cuentaActual: "111", credencial: "cliente" });
    expect(screen.getByRole("button", { name: "Actualizar token" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Usar la credencial de la agencia" }));
    expect(conectarCuentaMetaAds).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Usar la de la agencia" }));
    await waitFor(() => expect(conectarCuentaMetaAds).toHaveBeenCalledWith("c1", "111", "agencia"));
  });

  it("«Cambiar de cuenta» lista las cuentas del cliente y conecta sin pasar credencial", async () => {
    vi.mocked(listarCuentasMetaAdsDeCliente).mockResolvedValue({ ok: true, cuentas });
    vi.mocked(conectarCuentaMetaAds).mockResolvedValue({ ok: true, cambio: "cambiada" });
    montar({ cuentaActual: "111", credencial: "cliente" });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar de cuenta" }));
    const selector = await screen.findByLabelText("Cuenta publicitaria de Meta");
    expect(listarCuentasMetaAdsDeCliente).toHaveBeenCalledWith("c1");
    fireEvent.change(selector, { target: { value: "222" } });
    fireEvent.click(screen.getByRole("button", { name: "Conectar" }));
    await waitFor(() => expect(conectarCuentaMetaAds).toHaveBeenCalledWith("c1", "222", undefined));
  });
});
