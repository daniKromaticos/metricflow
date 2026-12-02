// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NavegacionSecciones } from "./navegacion-secciones";

let rutaActual = "/clientes/beco/anuncios";
vi.mock("next/navigation", () => ({ usePathname: () => rutaActual }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    "aria-current": actual,
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { transitionTypes?: string[] }) => (
    <a
      href={href}
      aria-current={actual}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
    >
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const props = {
  slug: "beco",
  secciones: ["resumen", "trafico", "anuncios"] as const,
  mostrarConexiones: false,
};
const activa = () => screen.getByRole("link", { current: "page" }).textContent;

describe("NavegacionSecciones · pestaña pulsada", () => {
  it("al volver a la ruta de origen por otro enlace, marca la pestaña real (no la pulsada antes)", () => {
    rutaActual = "/clientes/beco/anuncios";
    const { rerender } = render(<NavegacionSecciones {...props} />);
    expect(activa()).toBe("Anuncios");

    // Desde Anuncios se pulsa Resumen: se marca al instante.
    fireEvent.click(screen.getByRole("link", { name: "Resumen" }));
    expect(activa()).toBe("Resumen");

    // Llega el Resumen.
    rutaActual = "/clientes/beco";
    rerender(<NavegacionSecciones {...props} />);
    expect(activa()).toBe("Resumen");

    // Una tarjeta del Resumen lleva de vuelta a Anuncios: debe marcarse Anuncios.
    rutaActual = "/clientes/beco/anuncios";
    rerender(<NavegacionSecciones {...props} />);
    expect(activa()).toBe("Anuncios");
  });
});
