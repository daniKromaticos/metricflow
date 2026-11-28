import type { Metadata, Viewport } from "next";
import { Geist, Rubik } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Dos familias: Geist para la interfaz y los números del tablero (cifras tabulares nítidas a
// tamaños pequeños) y Rubik, la tipografía de la agencia, solo en títulos.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const rubik = Rubik({
  variable: "--font-rubik",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "MetricFlow · Kromáticos",
  description:
    "MetricFlow by Kromáticos: insights de campañas y reportes de ventas para la agencia y sus clientes.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // Un solo color: la app aún no aplica la clase .dark. Al añadir modo oscuro, volver a
  // poner el color por prefers-color-scheme y revisar los dark:bg-input/* de shadcn.
  themeColor: "#fbf9f5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: algunas extensiones del navegador añaden atributos a <html> y
    // <body> antes de hidratar. Solo afecta a los atributos de ESTAS dos etiquetas.
    <html
      lang="es"
      className={`${geistSans.variable} ${rubik.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        {children}
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
