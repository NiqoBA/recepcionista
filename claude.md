# Proyecto: AI Chat Receptionist SaaS (nombre a definir)

## Qué estamos construyendo
SaaS que provee un widget de chat AI embebible para sitios web de negocios en Uruguay
con clientes de ticket alto o extranjeros (inmobiliarias como foco primario, hoteles
boutique como secundario). El negocio da su URL, el sistema scrapea el sitio y arma una
knowledge base con RAG. El widget responde 24/7 preguntas de visitantes, captura leads
(nombre/email/teléfono) durante la conversación natural, y puede hacer handoff a humano.

## Stack
- Next.js 14+ (App Router) para dashboard, landing y API routes
- Supabase: Postgres + pgvector (embeddings) + Auth
- LLM de chat: OpenAI gpt-4o-mini vía OpenAI SDK (parametrizado por
  CHAT_MODEL_PROVIDER / CHAT_MODEL_NAME; evaluando volver a DeepSeek antes
  de producción por costo)
- Embeddings: OpenAI text-embedding-3-small (1536 dims, barato y buena calidad)
- Stripe para billing (fase posterior, no MVP)
- Deploy en Coolify (self-hosted VPS)
- Widget: vanilla JS sin dependencias, servido como script standalone, UI en Shadow DOM

## Modelo de datos
- tenants (id, name, plan, message_count, message_limit, created_at)
- sites (id, tenant_id, url, vertical enum['real_estate','hotel'], crawl_status, last_crawled_at)
- chunks (id, site_id, content, embedding vector(1536), source_url, metadata jsonb)
  -- metadata jsonb guarda cosas específicas del vertical: para real_estate {precio, zona,
  -- tipo_propiedad, m2}; para hotel {tipo_habitacion, precio_noche, temporada}. Esto permite
  -- filtrar el retrieval además de la búsqueda semántica.
- conversations (id, tenant_id, session_id, visitor_meta jsonb, status)
- messages (id, conversation_id, role, content, created_at)
- leads (id, conversation_id, name, email, phone, captured_at, notes)

## Convenciones de código
- TypeScript estricto, sin `any`
- Nombres en inglés
- Server actions / route handlers para lógica de backend, nunca exponer API keys al cliente
- Cada tenant queries SIEMPRE filtradas por tenant_id — aislamiento multi-tenant es crítico
- Componentes chicos, sin lógica de negocio en componentes UI
- Variables de entorno: OPENAI_API_KEY, DEEPSEEK_API_KEY (si provider=deepseek),
  CHAT_MODEL_PROVIDER (openai|deepseek), CHAT_MODEL_NAME, SUPABASE_URL,
  SUPABASE_SERVICE_KEY

## Prioridad de desarrollo (saltar auth/landing/billing por ahora)
1. Schema de Supabase + pgvector setup
2. Crawler + pipeline de ingesta (scrape → chunk → embed con OpenAI → guardar)
3. Chat engine: retrieval + system prompt por vertical + llamada a DeepSeek + streaming
4. Widget embebible mínimo para probar el loop end-to-end
5. (Después) Dashboard, auth, billing, lead capture avanzado

## Cómo quiero trabajar
- No avances de fase sin que yo confirme que la anterior funciona con datos reales
  (probar con 1 sitio de inmobiliaria real).
- Explicame brevemente decisiones de arquitectura no triviales antes de implementarlas.
- Priorizá un loop end-to-end funcionando (aunque sea feo) sobre features a medias.