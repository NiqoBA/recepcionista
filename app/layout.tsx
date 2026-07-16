import type { ReactNode } from "react";

export const metadata = {
  title: "Recepcionista — demo Uruguargen",
  description: "Demo del widget de chat AI para inmobiliarias",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="es">
      <body style={{ margin: 0, background: "#f7f3ee" }}>{children}</body>
    </html>
  );
}
