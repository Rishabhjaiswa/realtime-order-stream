import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import { createApp } from '../src/api/app.js';
import { OrderService } from '../src/application/services/order-service.js';
import type { AppConfig } from '../src/config/env.js';
import type { Order } from '../src/domain/entities/order.js';
import type { CreateOrderInput, ListOrdersFilter, OrderRepository, UpdateOrderInput } from '../src/domain/repositories/order-repository.js';
import type { PostgresOrderListener } from '../src/infrastructure/database/postgres-listener.js';
import { AppMetrics } from '../src/infrastructure/metrics/app-metrics.js';
import type { WebSocketHub } from '../src/infrastructure/websocket/websocket-hub.js';

class InMemoryOrderRepository implements OrderRepository {
  private readonly items = new Map<string, Order>();

  public async create(input: CreateOrderInput): Promise<Order> {
    const order: Order = { id: randomUUID(), ...input, updatedAt: new Date() };
    this.items.set(order.id, order);
    return order;
  }

  public async findById(id: string): Promise<Order | null> {
    return this.items.get(id) ?? null;
  }

  public async findMany(filter: ListOrdersFilter = {}): Promise<Order[]> {
    const list = [...this.items.values()].filter((order) =>
      (!filter.status || order.status === filter.status) &&
      (!filter.customerName || order.customerName === filter.customerName) &&
      (!filter.productName || order.productName === filter.productName)
    );
    return list.slice(0, filter.limit ?? 50);
  }

  public async update(id: string, input: UpdateOrderInput): Promise<Order> {
    const existing = this.items.get(id);
    if (!existing) throw Object.assign(new Error('Not found'), { code: 'P2025' });
    const updated: Order = {
      ...existing,
      ...(input.customerName !== undefined ? { customerName: input.customerName } : {}),
      ...(input.productName !== undefined ? { productName: input.productName } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      updatedAt: new Date()
    };
    this.items.set(id, updated);
    return updated;
  }

  public async delete(id: string): Promise<Order> {
    const existing = this.items.get(id);
    if (!existing) throw Object.assign(new Error('Not found'), { code: 'P2025' });
    this.items.delete(id);
    return existing;
  }

  public async ping(): Promise<void> {}
}

const testConfig: AppConfig = {
  NODE_ENV: 'test',
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://orders:orders@localhost:5432/orders',
  LOG_LEVEL: 'silent',
  CORS_ORIGIN: 'http://localhost:5173',
  WS_PATH: '/ws',
  HEARTBEAT_MS: 30_000,
  MAX_EVENTS_PER_SECOND: 100,
  REPLAY_SIZE: 20,
  APP_VERSION: '1.0.0'
};

describe('REST API', () => {
  let closeApp: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await closeApp?.();
    closeApp = undefined;
  });

  async function buildTestApp() {
    const repository = new InMemoryOrderRepository();
    const app = await createApp({
      config: testConfig,
      logger: pino({ enabled: false }),
      service: new OrderService(repository),
      repository,
      listener: { healthy: true } as PostgresOrderListener,
      hub: { connectedClients: 2 } as WebSocketHub,
      metrics: new AppMetrics()
    });
    closeApp = () => app.close();
    return app;
  }

  it('supports full CRUD lifecycle and returns 204 with empty body on delete', async () => {
    const app = await buildTestApp();

    const created = await app.inject({
      method: 'POST',
      url: '/orders',
      payload: { customerName: 'Ada', productName: 'AAPL', status: 'PENDING' }
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json() as { data: Order };
    const id = createdBody.data.id;

    const fetched = await app.inject({ method: 'GET', url: `/orders/${id}` });
    expect(fetched.statusCode).toBe(200);
    expect((fetched.json() as { data: Order }).data.customerName).toBe('Ada');

    const listed = await app.inject({ method: 'GET', url: '/orders?status=PENDING' });
    expect(listed.statusCode).toBe(200);
    expect((listed.json() as { data: Order[] }).data).toHaveLength(1);

    const updated = await app.inject({
      method: 'PATCH',
      url: `/orders/${id}`,
      payload: { status: 'FILLED' }
    });
    expect(updated.statusCode).toBe(200);
    expect((updated.json() as { data: Order }).data.status).toBe('FILLED');

    const deleted = await app.inject({ method: 'DELETE', url: `/orders/${id}` });
    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe('');

    const missing = await app.inject({ method: 'GET', url: `/orders/${id}` });
    expect(missing.statusCode).toBe(404);
  });

  it('returns 400 on invalid payloads and 200 on health/metrics endpoints', async () => {
    const app = await buildTestApp();

    const invalid = await app.inject({ method: 'POST', url: '/orders', payload: { customerName: '' } });
    expect(invalid.statusCode).toBe(400);

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect((health.json() as { status: string }).status).toBe('ok');

    const metrics = await app.inject({ method: 'GET', url: '/metrics' });
    expect(metrics.statusCode).toBe(200);
    expect((metrics.json() as { connectedClients: number }).connectedClients).toBe(2);
  });
});
