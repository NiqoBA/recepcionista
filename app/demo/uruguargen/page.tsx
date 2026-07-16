import { WidgetEmbed } from "../widget-embed";

const EXAMPLES = [
  "Tienen algo en Solymar con 2 dormitorios?",
  "Casa cerca de la playa por menos de 300 mil dólares",
  "Algo en Ciudad de la Costa entre 200 y 400 mil",
];

/**
 * Demo “client site” for Uruguargen — widget same-origin via /widget.js.
 */
export default function UruguargenDemoPage() {
  return (
    <>
      <main className="demo">
        <header className="top">
          <span className="logo">Uruguargen</span>
          <nav>
            <span>Propiedades</span>
            <span>Nosotros</span>
            <span>Contacto</span>
          </nav>
        </header>

        <section className="hero">
          <p className="eyebrow">Inmobiliaria · Costa & Montevideo</p>
          <h1>Encontrá tu próximo hogar</h1>
          <p className="sub">
            Página de demo del recepcionista web. Abrí el chat abajo a la
            derecha y preguntá como le preguntarías a un asesor.
          </p>
        </section>

        <section className="grid" aria-label="Ejemplos">
          <h2>Ejemplos de qué preguntar</h2>
          <ul>
            {EXAMPLES.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>

        <footer className="foot">Demo · tenant Uruguargen</footer>
      </main>

      <style>{`
        .demo {
          --sand: #f3efe6;
          --ink: #1a2332;
          --accent: #c45c26;
          --line: #d9d2c5;
          min-height: 100dvh;
          box-sizing: border-box;
          padding: 0 0 6rem;
          background:
            linear-gradient(180deg, #faf7f1 0%, var(--sand) 100%);
          color: var(--ink);
          font-family: "Georgia", "Times New Roman", serif;
        }
        .top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 1.25rem clamp(1.25rem, 4vw, 2.5rem);
          border-bottom: 1px solid var(--line);
        }
        .logo {
          font-size: 1.35rem;
          font-weight: 700;
          letter-spacing: -0.02em;
        }
        nav {
          display: flex;
          gap: 1.25rem;
          font-family: "Segoe UI", system-ui, sans-serif;
          font-size: 0.85rem;
          color: #5a6578;
        }
        .hero {
          padding: clamp(2.5rem, 8vw, 4.5rem) clamp(1.25rem, 4vw, 2.5rem) 2rem;
          max-width: 40rem;
        }
        .eyebrow {
          margin: 0 0 0.5rem;
          font-family: "Segoe UI", system-ui, sans-serif;
          font-size: 0.75rem;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--accent);
        }
        h1 {
          margin: 0 0 1rem;
          font-size: clamp(2rem, 5vw, 3rem);
          line-height: 1.15;
          font-weight: 700;
        }
        .sub {
          margin: 0;
          font-family: "Segoe UI", system-ui, sans-serif;
          font-size: 1.05rem;
          line-height: 1.55;
          color: #4a5568;
        }
        .grid {
          padding: 0 clamp(1.25rem, 4vw, 2.5rem) 2rem;
          max-width: 40rem;
        }
        .grid h2 {
          margin: 0 0 0.85rem;
          font-family: "Segoe UI", system-ui, sans-serif;
          font-size: 0.75rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: #6b7280;
        }
        .grid ul {
          margin: 0;
          padding: 0;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 0.6rem;
        }
        .grid li {
          font-family: "Segoe UI", system-ui, sans-serif;
          padding: 0.9rem 1rem;
          background: #fff;
          border: 1px solid var(--line);
          border-radius: 6px;
          font-size: 0.95rem;
          line-height: 1.4;
        }
        .foot {
          padding: 1.5rem clamp(1.25rem, 4vw, 2.5rem);
          font-family: "Segoe UI", system-ui, sans-serif;
          font-size: 0.8rem;
          color: #8a93a3;
          border-top: 1px solid var(--line);
        }
        @media (max-width: 560px) {
          nav { display: none; }
        }
      `}</style>

      <WidgetEmbed
        tenantId="22877b13-a6ec-4ef1-90c1-0b81b65b20b1"
        businessName="Uruguargen"
        whatsappNumber="598096420120"
        apiBase=""
        hintText="¿Buscás alguna propiedad? Preguntame"
      />
    </>
  );
}
