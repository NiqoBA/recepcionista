import { WidgetEmbed } from "../widget-embed";

const EXAMPLES = [
  "2 dormitorios en Cordón menos de 150 mil",
  "Apartamentos en Pocitos con garaje",
  "Monoambiente en Cordón a estrenar",
];

/**
 * Demo “client site” for PROP — widget same-origin via /widget.js.
 */
export default function PropDemoPage() {
  return (
    <>
      <main className="demo">
        <header className="top">
          <span className="logo">PROP</span>
          <nav>
            <span>Comprar</span>
            <span>Barrios</span>
            <span>Contacto</span>
          </nav>
        </header>

        <section className="hero">
          <p className="eyebrow">Inmobiliaria · Montevideo</p>
          <h1>Apartamentos en Cordón y Pocitos</h1>
          <p className="sub">
            Página de demo del recepcionista web. Abrí el chat y filtrá por
            barrio, dormitorios y presupuesto — la metadata estructurada hace
            el match exacto.
          </p>
        </section>

        <section className="strip" aria-hidden="true">
          <div className="block a" />
          <div className="block b" />
          <div className="block c" />
        </section>

        <section className="grid" aria-label="Ejemplos">
          <h2>Ejemplos de qué preguntar</h2>
          <ul>
            {EXAMPLES.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </section>

        <footer className="foot">Demo · tenant PROP</footer>
      </main>

      <style>{`
        .demo {
          --bg: #0f1419;
          --panel: #1a222c;
          --ink: #e8eef4;
          --muted: #8b9aab;
          --teal: #2dd4bf;
          --line: #2a3542;
          min-height: 100dvh;
          box-sizing: border-box;
          padding: 0 0 6rem;
          background: var(--bg);
          color: var(--ink);
          font-family: "Segoe UI", system-ui, sans-serif;
        }
        .top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 1.15rem clamp(1.25rem, 4vw, 2.5rem);
          border-bottom: 1px solid var(--line);
        }
        .logo {
          font-size: 1.2rem;
          font-weight: 800;
          letter-spacing: 0.12em;
          color: var(--teal);
        }
        nav {
          display: flex;
          gap: 1.25rem;
          font-size: 0.85rem;
          color: var(--muted);
        }
        .hero {
          padding: clamp(2.5rem, 7vw, 4rem) clamp(1.25rem, 4vw, 2.5rem) 1.5rem;
          max-width: 38rem;
        }
        .eyebrow {
          margin: 0 0 0.5rem;
          font-size: 0.72rem;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--teal);
        }
        h1 {
          margin: 0 0 1rem;
          font-size: clamp(1.75rem, 4.5vw, 2.6rem);
          line-height: 1.15;
          font-weight: 700;
          letter-spacing: -0.02em;
        }
        .sub {
          margin: 0;
          font-size: 1.02rem;
          line-height: 1.55;
          color: var(--muted);
        }
        .strip {
          display: grid;
          grid-template-columns: 2fr 1fr 1.4fr;
          gap: 0.65rem;
          padding: 0 clamp(1.25rem, 4vw, 2.5rem) 2rem;
          max-width: 44rem;
        }
        .block {
          height: 4.5rem;
          border-radius: 8px;
          background: var(--panel);
          border: 1px solid var(--line);
        }
        .block.a {
          background: linear-gradient(135deg, #1e3a3a, var(--panel));
        }
        .block.b {
          background: linear-gradient(160deg, #243044, var(--panel));
        }
        .block.c {
          background: linear-gradient(200deg, #2a2838, var(--panel));
        }
        .grid {
          padding: 0 clamp(1.25rem, 4vw, 2.5rem) 2rem;
          max-width: 38rem;
        }
        .grid h2 {
          margin: 0 0 0.85rem;
          font-size: 0.72rem;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--muted);
        }
        .grid ul {
          margin: 0;
          padding: 0;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 0.55rem;
        }
        .grid li {
          padding: 0.85rem 1rem;
          background: var(--panel);
          border: 1px solid var(--line);
          border-radius: 8px;
          font-size: 0.95rem;
          line-height: 1.4;
        }
        .foot {
          padding: 1.5rem clamp(1.25rem, 4vw, 2.5rem);
          font-size: 0.8rem;
          color: #5c6b7c;
          border-top: 1px solid var(--line);
        }
        @media (max-width: 560px) {
          nav { display: none; }
          .strip { grid-template-columns: 1fr 1fr; }
          .block.c { display: none; }
        }
      `}</style>

      <WidgetEmbed
        tenantId="d5fc8015-f977-4fad-b85d-9de80a8bb5dc"
        businessName="PROP"
        whatsappNumber="59899884544"
        apiBase=""
        hintText="¿Buscás departamento? Preguntame"
      />
    </>
  );
}
