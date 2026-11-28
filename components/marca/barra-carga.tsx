/**
 * Barra de carga con los colores de la marca, fija en el borde superior de la ventana.
 * Se renderiza DENTRO de los esqueletos de carga (fallbacks de Suspense): aparece mientras hay
 * un loader activo y desaparece sola cuando el contenido real lo sustituye. Si hay varios
 * esqueletos a la vez, las barras se superponen en el mismo sitio.
 *
 * Suavidad (app/globals.css, .barra-carga): degradado continuo entre los tonos de la marca que
 * fluye en bucle sin saltos, y aparición con fundido tras un breve retardo para que una carga
 * casi instantánea no la haga parpadear. Con "reducir movimiento" es una franja fija.
 */
export function BarraCarga() {
  return (
    <div
      role="progressbar"
      aria-label="Cargando"
      aria-busy="true"
      className="barra-carga pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]"
    />
  );
}
