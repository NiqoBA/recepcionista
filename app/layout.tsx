import type { ReactNode } from "react";

export const metadata = {
  title: "Recepcionista Web — Uruguargen Inmobiliaria",
  description: "Demo del recepcionista AI para Uruguargen",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="es">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
