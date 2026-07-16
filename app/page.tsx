import Script from "next/script";

const EXAMPLES = [
  "Tienen algo en Solymar con 2 dormitorios?",
  "Casa o apartamento en Montevideo por menos de 300 mil dólares",
  "Algo en Costanera Village entre 200 y 400 mil",
  "Propiedad cerca de la playa en Ciudad de la Costa",
];

/**
 * Minimal demo landing — yellow + blue (Uruguargen palette) + chat widget.
 */
export default function HomePage() {
  return (
    <>
      <main className="landing">
        <p className="brand">Recepcionista Web</p>
        <h1 className="client">Uruguargen Inmobiliaria</h1>
        <p className="lead">
          Abrí el chat abajo a la derecha y preguntá como le preguntarías a
          un asesor.
        </p>

        <section className="examples" aria-label="Ejemplos">
          <h2>Ejemplos de qué decir</h2>
          <ul>
            {EXAMPLES.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>
      </main>

      <style>{`
        .landing {
          --blue: #0a3d8f;
          --blue-deep: #072a63;
          --yellow: #f5c400;
          --yellow-soft: #ffe566;
          --ink: #0c1a33;
          min-height: 100dvh;
          box-sizing: border-box;
          padding: clamp(2.5rem, 8vw, 5rem) clamp(1.25rem, 4vw, 2.5rem) 7rem;
          background:
            radial-gradient(ellipse 80% 60% at 100% 0%, rgba(245, 196, 0, 0.35), transparent 55%),
            linear-gradient(165deg, var(--blue) 0%, var(--blue-deep) 55%, #041830 100%);
          color: #fff;
          font-family: "Segoe UI", system-ui, sans-serif;
        }
        .brand {
          margin: 0 0 0.35rem;
          font-size: clamp(2rem, 6vw, 3.25rem);
          font-weight: 800;
          letter-spacing: -0.03em;
          line-height: 1.1;
          color: var(--yellow);
        }
        .client {
          margin: 0 0 1.25rem;
          font-size: clamp(1.15rem, 2.8vw, 1.5rem);
          font-weight: 600;
          color: #fff;
          letter-spacing: 0.01em;
        }
        .lead {
          margin: 0 0 2.5rem;
          max-width: 28rem;
          font-size: 1.05rem;
          line-height: 1.5;
          color: rgba(255, 255, 255, 0.85);
        }
        .examples {
          max-width: 28rem;
        }
        .examples h2 {
          margin: 0 0 0.75rem;
          font-size: 0.8rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: var(--yellow-soft);
        }
        .examples ul {
          margin: 0;
          padding: 0;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 0.65rem;
        }
        .examples li {
          padding: 0.85rem 1rem;
          background: rgba(255, 255, 255, 0.08);
          border-left: 3px solid var(--yellow);
          border-radius: 0 8px 8px 0;
          font-size: 0.95rem;
          line-height: 1.4;
          color: rgba(255, 255, 255, 0.95);
        }
      `}</style>

      <Script
        src="/widget.js"
        strategy="afterInteractive"
        data-tenant-id="22877b13-a6ec-4ef1-90c1-0b81b65b20b1"
        data-business-name="Uruguargen"
        data-whatsapp-number="598096420120"
        data-hint-text="¿Buscás alguna propiedad? Preguntame"
      />
    </>
  );
}
