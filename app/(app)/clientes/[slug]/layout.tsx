// La cabecera (cliente, periodo y pestañas) la pinta cada página: depende de `?periodo=` y un
// layout no recibe searchParams. Ver ./cabecera.tsx. Cada página verifica la sesión por sí misma.
export default function LayoutCliente({ children }: LayoutProps<"/clientes/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      {children}
    </main>
  );
}
