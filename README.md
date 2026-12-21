# Realtime Order Stream

Production-oriented Node.js/TypeScript service that streams every mutation of PostgreSQL's `orders` table to WebSocket clients without polling. It is deliberately designed around seams that are useful in a low-latency, high-observability backend: isolated transport adapters, immutable events, correlation IDs, bounded replay, failure-aware listeners, and measurable processing.

## What is included

- Fastify REST write API with Zod validation, request IDs, Helmet, and CORS
- Prisma repository implementation over PostgreSQL
- PostgreSQL `AFTER INSERT OR UPDATE OR DELETE` trigger + `LISTEN / NOTIFY`
- Event bus with middleware, subscription disposal, and a Kafka/Redis-ready boundary
- Event factory producing versioned `OrderCreated`, `OrderUpdated`, `OrderDeleted`, and `OrderStatusChanged` events
- `ws` hub with client IDs, ping/pong heartbeats, compression, replay, filters, and per-client event limiting
- Buffered update coalescing (10 ms, by order) to reduce burst fan-out
- JSON health and metrics operational endpoints
- Reconnecting terminal client built with Chalk, Ora, Boxen, and cli-table3
- Unit tests plus an opt-in real PostgreSQL trigger integration test

## Architecture

```mermaid
flowchart LR
  API["Fastify write API"] --> DB[("PostgreSQL orders")]
  SQL["Any SQL writer"] --> DB
  DB --> T["AFTER row trigger"]
  T --> N["pg_notify('orders_changed')"]
  N --> L["Dedicated pg LISTEN client"]
  L --> F["OrderEventFactory"]
  F --> B["EventBus + middleware"]
  B --> P["Debounced EventProcessor"]
  P --> R["Replay buffer"]
  P --> W["WebSocket Hub"]
  W --> C["Connected clients"]
```

The API does not publish WebSocket messages. The database is the source of truth and its trigger is the sole external-event source, so database writers outside this service receive identical behavior.

## Event flow

```mermaid
sequenceDiagram
  participant W as SQL writer
  participant P as PostgreSQL
  participant L as LISTEN client
  participant B as EventBus
  participant H as WS hub
  participant C as Client
  W->>P: INSERT / UPDATE / DELETE orders
  P->>P: trigger serializes canonical JSON
  P-->>L: NOTIFY orders_changed
  L->>B: validated, versioned DomainEvent
  B->>H: processor and replay buffer
  H-->>C: compressed event (when filter matches)
```

## Quick start

Prerequisites: Node 20+, Docker (or PostgreSQL 16+).

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npx prisma migrate deploy
npm run dev
```

In another terminal:

```bash
npm run client
curl -X POST http://localhost:3000/orders \
  -H 'content-type: application/json' \
  -d '{"customerName":"Ada","productName":"AAPL","status":"PENDING"}'
```

Or start the complete stack with `docker compose up --build`.

Open `http://localhost:3000/` for the included browser console. It creates, updates, and deletes orders through the REST API while displaying the resulting PostgreSQL-triggered WebSocket events.

## Public API

| Endpoint | Purpose |
| --- | --- |
| `GET /orders` | List orders (optional `status`, `customerName`, `productName`, `limit`) |
| `GET /orders/:id` | Fetch a single order by UUID |
| `POST /orders` | Create an order |
| `PATCH /orders/:id` | Update an order |
| `DELETE /orders/:id` | Delete an order |
| `GET /health` | Checks repository, listener, sockets, version, uptime |
| `GET /metrics` | Connected clients, throughput, process CPU/memory, average latency |
| `GET /ws` | WebSocket upgrade endpoint |

Example filter after connecting to `/ws`:

```json
{"type":"subscribe","filters":{"status":"FILLED","product":"AAPL"}}
```

The welcome response carries a stable connection `clientId`; the first messages after it are the bounded replay (default 20). Clients should reconnect with exponential backoff—the included terminal client does this.

## Folder structure

```text
src/
  api/controllers/          REST and operational endpoints
  application/              DTOs, bus, event factory, processor, service
  domain/                   Entity, event, repository contracts
  infrastructure/
    database/               Prisma adapter and resilient pg listener
    logger/ metrics/ websocket/
  client/                   terminal consumer
prisma/migrations/          schema and trigger DDL
tests/                      unit and PostgreSQL integration checks
```

## Why LISTEN/NOTIFY instead of polling?

Polling wastes database work, has a latency/throughput trade-off, and risks missed ordering boundaries. `LISTEN / NOTIFY` wakes consumers only after the emitting transaction commits. It offers low operational complexity for moderate notification volumes while keeping the database as the canonical change detector.

`NOTIFY` is intentionally not a durable event log: payloads are limited and disconnected consumers can miss events. This service mitigates reconnect UX with replay from process memory, not delivery guarantees. For financial-grade recovery, use an outbox table with a transactional relay and a durable broker.

## Scaling strategy and trade-offs

Each instance owns a PostgreSQL listener and locally broadcasts notifications. PostgreSQL fans `NOTIFY` to every listening instance; connection-local WebSocket fan-out makes horizontal scaling straightforward behind a load balancer with WebSocket affinity. The listener is isolated from Prisma’s pool, reconnects with capped exponential backoff, and exposes its state through `/health`.

At higher fan-out or when durable cross-region delivery is required, replace `InMemoryEventBus` with a Kafka publisher/consumer adapter. The `EventBus` boundary and immutable event envelope mean the WebSocket processor need not change. For lower-latency multi-node ephemeral fan-out, a Redis Pub/Sub adapter is also viable; Redis Streams may be chosen when consumer recovery is needed.

The 10 ms update coalescer trades delivery of every intermediate ordinary update for bounded client pressure. Lifecycle events and status-change events remain immediate. Tune or disable it per market-data semantics.

## Security and operations

Inputs are strict Zod schemas and string fields are trimmed/bounded. Helmet and explicit CORS are registered before application routes. Put database credentials in a secret manager, restrict the listener DB principal to required tables/channels, terminate TLS at the edge, and protect write APIs with application authentication in a real deployment.

Logs are structured Pino records and include request IDs, execution/database timing, event correlation IDs, event latency, and active sockets. Development logging uses colored `pino-pretty`; production emits JSON for a log pipeline.

## Tests

```bash
npm test
```

The trigger integration test runs only when `DATABASE_URL` is supplied and migrations have been applied. In CI, start PostgreSQL, run `prisma migrate deploy`, then run `npm test` with `DATABASE_URL` set.

For a complete local smoke test—including REST, the database trigger, `LISTEN / NOTIFY`, event delivery, WebSockets, and `/health`—run:

```bash
npm run smoke:live
```
