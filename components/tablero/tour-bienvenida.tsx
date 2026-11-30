"use client";

import "driver.js/dist/driver.css";
import { CircleHelp } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { marcarTourVisto } from "@/lib/tour/acciones";
import { conSeleccion, leerSeleccion } from "./periodo";
import { pasosPresentes, pasosTour, resumenCargado } from "./pasos-tour";

/** Cuánto se espera a que cargue el Resumen antes de arrancar con lo que haya. */
const ESPERA_MAXIMA_MS = 8000;
const INTERVALO_MS = 150;

type Instancia = { destroy: () => void; isActive: () => boolean };

/**
 * Tour de bienvenida (driver.js, vanilla) y su botón «Ver recorrido». Vive en la cabecera del
 * layout, así que persiste al cambiar de sección.
 * - Arranca solo si `pendiente` (cliente que no lo ha visto) y se está en el Resumen, una vez.
 * - «Ver recorrido» lo abre a mano; fuera del Resumen navega primero al Resumen conservando el
 *   periodo. No marca nada si el usuario no es cliente (`marcar`).
 * - Espera a que el Resumen haya cargado (algún grupo o el estado vacío) y filtra los pasos
 *   cuyo elemento no esté en el DOM.
 * - Al terminar, cerrar (también en un paso intermedio) o navegar a mitad, llama a
 *   `marcarTourVisto()` una sola vez.
 */
export function TourBienvenida({
  slug,
  nombreCliente,
  pendiente,
  marcar,
}: {
  slug: string;
  nombreCliente: string;
  /** El cliente aún no ha visto el tour: se abre solo en el Resumen. */
  pendiente: boolean;
  /** El usuario es cliente: al cerrar el tour se marca como visto. */
  marcar: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const rutaResumen = `/clientes/${slug}`;
  const enResumen = pathname.replace(/\/+$/, "") === rutaResumen;

  const instancia = useRef<Instancia | null>(null);
  const autoIniciado = useRef(false);
  const manualPendiente = useRef(false);
  const marcado = useRef(false);
  const arrancando = useRef(false);
  // Ruta actual para comprobarla tras el `await` del import dinámico.
  const enResumenRef = useRef(enResumen);
  useEffect(() => {
    enResumenRef.current = enResumen;
  }, [enResumen]);
  const claveSesion = `tour-visto:${slug}`;

  /**
   * Marca el tour como visto una sola vez por cierre. Si la acción falla (red, servidor), se
   * deja `marcado` a false para reintentar en el siguiente cierre; el tour no se rompe. La marca
   * en sessionStorage evita que, dentro de la misma sesión, un remontaje lo relance aunque
   * `pendiente` siga a true.
   */
  function marcarVisto() {
    if (!marcar || marcado.current) return;
    marcado.current = true;
    try {
      sessionStorage.setItem(claveSesion, "1");
    } catch {
      // sessionStorage no disponible: queda la guardia en memoria (autoIniciado).
    }
    marcarTourVisto()
      .then((r) => {
        if (!r.ok) marcado.current = false;
      })
      .catch(() => {
        marcado.current = false;
      });
  }

  function vistoEnSesion(): boolean {
    try {
      return sessionStorage.getItem(claveSesion) === "1";
    } catch {
      return false;
    }
  }

  async function arrancar() {
    // `instancia` se asigna tras el await: `arrancando` evita dos tours (temporizador + clic).
    if (arrancando.current || instancia.current?.isActive()) return;
    arrancando.current = true;
    try {
      await abrir();
    } finally {
      arrancando.current = false;
    }
  }

  async function abrir() {
    const { driver } = await import("driver.js");
    // Si mientras cargaba el chunk el usuario salió del Resumen, no se lanza un tour parcial.
    if (!enResumenRef.current) return;
    const pasos = pasosPresentes(pasosTour(nombreCliente));
    if (pasos.length === 0) return;
    const reducir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const d = driver({
      steps: pasos,
      animate: !reducir,
      smoothScroll: !reducir,
      showProgress: true,
      progressText: "{{current}} de {{total}}",
      nextBtnText: "Siguiente",
      prevBtnText: "Anterior",
      doneBtnText: "Terminar",
      closeBtnLabel: "Cerrar",
      popoverClass: "tour-metricflow",
      allowClose: true,
      stagePadding: 6,
      onDestroyed: () => {
        instancia.current = null;
        marcarVisto();
      },
    });
    instancia.current = d;
    d.drive();
  }

  // Arranque (automático o pedido a mano) cuando se está en el Resumen y ya cargó.
  useEffect(() => {
    if (!enResumen) return;
    const quiereManual = manualPendiente.current;
    // `pendiente` viene del layout, que persiste entre secciones y no se vuelve a calcular al
    // marcar el tour: lo contienen `autoIniciado` (misma montura) y sessionStorage (remontajes).
    const quiereAuto = pendiente && !autoIniciado.current && !vistoEnSesion();
    if (!quiereManual && !quiereAuto) return;

    const inicio = Date.now();
    const temporizador = window.setInterval(() => {
      const listo = resumenCargado();
      if (!listo && Date.now() - inicio < ESPERA_MAXIMA_MS) return;
      window.clearInterval(temporizador);
      // Se marca como iniciado aquí, no al programar: el doble efecto de StrictMode cancela el
      // primer temporizador en el cleanup y solo el segundo llega a arrancar.
      autoIniciado.current = true;
      manualPendiente.current = false;
      arrancar().catch(() => {});
    }, INTERVALO_MS);
    return () => window.clearInterval(temporizador);
    // `arrancar` solo depende de refs y del nombre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enResumen, pendiente, pathname]);

  // Navegar a mitad del tour lo cierra (y lo marca como visto).
  useEffect(() => {
    return () => {
      if (instancia.current?.isActive()) instancia.current.destroy();
    };
  }, [pathname]);

  function verRecorrido() {
    if (enResumen) {
      arrancar().catch(() => {});
      return;
    }
    manualPendiente.current = true;
    const seleccion = leerSeleccion(Object.fromEntries(new URLSearchParams(location.search)));
    router.push(conSeleccion(rutaResumen, seleccion));
  }

  return (
    <Button variant="outline" size="sm" onClick={verRecorrido} data-tour="ver-recorrido">
      <CircleHelp aria-hidden="true" />
      Ver recorrido
    </Button>
  );
}
