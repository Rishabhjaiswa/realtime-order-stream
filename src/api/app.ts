import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Fastify, { type FastifyInstance, type RawReplyDefaultExpression, type RawRequestDefaultExpression, type RawServerDefault } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { z, ZodError } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Logger } from 'pino';
import { registerOrderController } from './controllers/order-controller.js';
import { registerOperationsController } from './controllers/operations-controller.js';
import type { OrderService } from '../application/services/order-service.js';
import type { OrderRepository } from '../domain/repositories/order-repository.js';
import type { PostgresOrderListener } from '../infrastructure/database/postgres-listener.js';
import type { AppMetrics } from '../infrastructure/metrics/app-metrics.js';
import type { WebSocketHub } from '../infrastructure/websocket/websocket-hub.js';

type AppInstance = FastifyInstance<RawServerDefault, RawRequestDefaultExpression, RawReplyDefaultExpression, Logger>;

export async function createApp(dependencies: {
  config: AppConfig; logger: Logger; service: OrderService; repository: OrderRepository; listener: PostgresOrderListener; hub: WebSocketHub; metrics: AppMetrics;
}): Promise<AppInstance> {
  const requestStarts = new Map<string, number>();
  const app: AppInstance = Fastify({ loggerInstance: dependencies.logger, requestIdHeader: 'x-request-id', genReqId: () => randomUUID() });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        connectSrc: ["'self'", 'ws:', 'wss:']
      }
    }
  });
  await app.register(cors, { origin: dependencies.config.CORS_ORIGIN.split(',').map((origin) => origin.trim()), credentials: true });

  app.addHook('onRequest', (request, _reply, done) => { requestStarts.set(request.id, performance.now()); done(); });
  app.addHook('onResponse', (request, reply, done) => {
    const startedAt = requestStarts.get(request.id) ?? performance.now();
    requestStarts.delete(request.id);
    request.log.info({ requestId: request.id, statusCode: reply.statusCode, executionTimeMs: performance.now() - startedAt, activeWebsockets: dependencies.hub.connectedClients }, 'HTTP request complete');
    done();
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: error.flatten() });
    if (isMissingRecordError(error)) return reply.code(404).send({ error: 'ORDER_NOT_FOUND' });
    request.log.error({ err: error, requestId: request.id }, 'Unhandled request failure');
    return reply.code(500).send({ error: 'INTERNAL_SERVER_ERROR', requestId: request.id });
  });

  registerOrderController(app, dependencies.service);
  registerOperationsController(app, dependencies);
  app.get('/', async (_request, reply) => {
    const page = await readFile(join(process.cwd(), 'public', 'index.html'), 'utf8');
    return reply.type('text/html; charset=utf-8').send(page);
  });
  app.get('/assets/:asset', async (request, reply) => {
    const { asset } = z.object({ asset: z.enum(['app.css', 'app.js']) }).parse(request.params);
    const contentType = asset.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8';
    const content = await readFile(join(process.cwd(), 'public', asset), 'utf8');
    return reply.type(contentType).send(content);
  });
  return app;
}

function isMissingRecordError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025';
}
