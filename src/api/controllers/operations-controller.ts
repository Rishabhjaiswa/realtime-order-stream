import type { FastifyInstance, RawReplyDefaultExpression, RawRequestDefaultExpression, RawServerDefault } from 'fastify';
import type { Logger } from 'pino';
import type { AppConfig } from '../../config/env.js';
import type { OrderRepository } from '../../domain/repositories/order-repository.js';
import type { PostgresOrderListener } from '../../infrastructure/database/postgres-listener.js';
import type { AppMetrics } from '../../infrastructure/metrics/app-metrics.js';
import type { WebSocketHub } from '../../infrastructure/websocket/websocket-hub.js';

type AppInstance = FastifyInstance<RawServerDefault, RawRequestDefaultExpression, RawReplyDefaultExpression, Logger>;

export function registerOperationsController(
  app: AppInstance,
  dependencies: { config: AppConfig; repository: OrderRepository; listener: PostgresOrderListener; hub: WebSocketHub; metrics: AppMetrics }
): void {
  app.get('/health', async (_request, reply) => {
    let database = 'ok';
    try { await dependencies.repository.ping(); } catch { database = 'unavailable'; }
    const healthy = database === 'ok' && dependencies.listener.healthy;
    return reply.code(healthy ? 200 : 503).send({
      status: healthy ? 'ok' : 'degraded',
      database,
      listener: dependencies.listener.healthy ? 'listening' : 'disconnected',
      websocket: { status: 'accepting', connectedClients: dependencies.hub.connectedClients },
      uptimeSeconds: process.uptime(),
      version: dependencies.config.APP_VERSION
    });
  });

  app.get('/metrics', async () => dependencies.metrics.snapshot(dependencies.hub.connectedClients));
}
