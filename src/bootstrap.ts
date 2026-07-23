import { PrismaClient } from '@prisma/client';
import { createApp } from './api/app.js';
import { InMemoryEventBus } from './application/events/event-bus.js';
import { OrderEventFactory } from './application/events/order-event-factory.js';
import { OrderEventProcessor } from './application/events/order-event-processor.js';
import { EventReplayBuffer } from './application/events/event-replay-buffer.js';
import { OrderService } from './application/services/order-service.js';
import type { AppConfig } from './config/env.js';
import { PrismaOrderRepository } from './infrastructure/database/prisma-order-repository.js';
import { PostgresOrderListener } from './infrastructure/database/postgres-listener.js';
import { createLogger } from './infrastructure/logger/logger.js';
import { AppMetrics } from './infrastructure/metrics/app-metrics.js';
import { WebSocketHub } from './infrastructure/websocket/websocket-hub.js';

export interface RealtimeRuntime {
  readonly app: Awaited<ReturnType<typeof createApp>>;
  readonly hub: WebSocketHub;
  start(): Promise<void>;
  close(): Promise<void>;
}

/** Composes concrete adapters; callers control the transport lifecycle. */
export async function createRealtimeRuntime(config: AppConfig): Promise<RealtimeRuntime> {
  const logger = createLogger(config);
  const prisma = new PrismaClient({ log: config.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'] });
  const repository = new PrismaOrderRepository(prisma);
  const bus = new InMemoryEventBus();
  const metrics = new AppMetrics();
  const replay = new EventReplayBuffer(config.REPLAY_SIZE);
  const hub = new WebSocketHub({ path: config.WS_PATH, heartbeatMs: config.HEARTBEAT_MS, maxEventsPerSecond: config.MAX_EVENTS_PER_SECOND, logger, replay: () => replay.latest() });
  const processor = new OrderEventProcessor(hub, replay, metrics, logger);
  const factory = new OrderEventFactory();
  const listener = new PostgresOrderListener({
    connectionString: config.DATABASE_LISTENER_URL ?? config.DATABASE_URL,
    channel: 'orders_changed', logger,
    onChange: async (change) => { for (const event of factory.create(change)) await bus.publish(event); }
  });
  bus.use(async (event, next) => {
    const startedAt = performance.now();
    await next();
    logger.debug({ eventId: event.eventId, eventType: event.type, pipelineMs: performance.now() - startedAt }, 'Event bus pipeline completed');
  });
  bus.subscribe((event) => processor.handle(event));
  const app = await createApp({ config, logger, service: new OrderService(repository), repository, listener, hub, metrics });

  return {
    app, hub,
    async start(): Promise<void> { hub.attach(app.server); await listener.start(); },
    async close(): Promise<void> {
      await processor.flush();
      await listener.stop();
      await hub.close();
      await app.close();
      await prisma.$disconnect();
    }
  };
}
