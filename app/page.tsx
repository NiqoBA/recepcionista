import Script from "next/script";

/**
 * Demo page that embeds the chat widget (same idea as widget/test.html).
 * On Vercel the widget is served from /widget.js and talks to this same origin.
 */
export default function HomePage() {
  return (
    <>
      <header
        style={{
          padding: "48px 24px 32px",
          background: "#2c3e2d",
          color: "#f7f3ee",
        }}
      >
        <h1
          style={{
            margin: "0 0 8px",
            fontSize: "clamp(1.8rem, 4vw, 2.6rem)",
            fontWeight: 500,
            fontFamily: 'Georgia, "Times New Roman", serif',
          }}
        >
          Uruguargen Inmobiliaria
        </h1>
        <p
          style={{
            margin: 0,
            maxWidth: "36rem",
            opacity: 0.85,
            lineHeight: 1.5,
            fontFamily: 'Georgia, "Times New Roman", serif',
          }}
        >
          Demo del recepcionista AI. Abrí el chat abajo a la derecha — habla
          con la knowledge base de uruguargen.com.uy.
        </p>
      </header>
      <main
        style={{
          maxWidth: 720,
          margin: "0 auto",
          padding: "32px 24px 120px",
          lineHeight: 1.6,
          fontFamily: 'Georgia, "Times New Roman", serif',
          color: "#1a1a1a",
          background: "#f7f3ee",
          minHeight: "60vh",
        }}
      >
        <p>
          Probá preguntas como “tienen algo en Solymar con 2 dormitorios”,
          “Costanera Village entre 200 y 400 mil” o “casa en Montevideo por
          menos de 300 mil dólares”.
        </p>
        <p
          style={{
            marginTop: 32,
            padding: 16,
            borderLeft: "3px solid #2c3e2d",
            background: "#fff",
            fontSize: "0.95rem",
          }}
        >
          API: <code>POST /api/chat</code> · widget:{" "}
          <code>/widget.js</code>
        </p>
      </main>

      <Script
        src="/widget.js"
        strategy="afterInteractive"
        data-tenant-id="22877b13-a6ec-4ef1-90c1-0b81b65b20b1"
        data-business-name="Uruguargen"
        data-whatsapp-number="598096420120"
      />
    </>
  );
}
