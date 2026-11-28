// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";
import { Toaster } from "./sonner";

describe("Toaster", () => {
  afterEach(() => {
    toast.dismiss();
    cleanup();
  });

  it("usa los estilos de la app (sin los de sonner) y el color va solo en el icono", async () => {
    render(<Toaster closeButton />);
    act(() => {
      toast.success("Invitación enviada", { description: "ana@agencia.com" });
    });
    const titulo = await screen.findByText("Invitación enviada");
    const aviso = titulo.closest("[data-sonner-toast]")!;
    expect(aviso.getAttribute("data-styled")).toBe("false");
    expect(aviso.className).toContain("bg-popover");
    expect(aviso.querySelector("[data-icon] svg")?.getAttribute("class")).toContain("text-exito");
    expect(screen.getByText("ana@agencia.com").className).toContain("text-muted-foreground");
    expect(screen.getByRole("button", { name: "Cerrar aviso" })).toBeTruthy();
  });

  it("error: icono en el rojo de marca", async () => {
    render(<Toaster />);
    act(() => {
      toast.error("No se pudo guardar");
    });
    const aviso = (await screen.findByText("No se pudo guardar")).closest("[data-sonner-toast]")!;
    expect(aviso.querySelector("[data-icon] svg")?.getAttribute("class")).toContain(
      "text-destructive",
    );
  });
});
