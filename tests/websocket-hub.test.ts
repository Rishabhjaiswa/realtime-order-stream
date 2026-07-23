import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import WebSocket from 'ws';
import { WebSocketHub } from '../src/infrastructure/websocket/websocket-hub.js';
import type { OrderEvent } from '../src/domain/events/order-events.js';

const event: OrderEvent = {
  eventId: 'a7db0f93-0492-4d0e-901d-c8584c2b8fad', type: 'OrderCreated', timestamp: new Date().toISOString(), version: 1, correlationId: 'tx:order',
  payload: { source: 'postgres-trigger', transactionId: 'tx', order: { id: '4c9c1c5c-9e17-4b76-9c94-2d4c10dcd36d', customerName: 'Ada', productName: 'AAPL', status: 'PENDING', updatedAt: new Date() } }
};

describe('WebSocketHub', () => {
  let server: Server | undefined;
  let hub: WebSocketHub | undefined;
  let client: WebSocket | undefined;

  afterEach(async () => {
    client?.close();
    await hub?.close();
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  });

  it('welcomes a client and broadcasts only events matching its subscription', async () => {
    const received: Array<{ type: string; event?: OrderEvent }> = [];
    server = createServer();
    hub = new WebSocketHub({ path: '/ws', heartbeatMs: 60_000, maxEventsPerSecond: 100, logger: pino({ enabled: false }), replay: () => [] });
    hub.attach(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');

    client = new WebSocket(`ws://127.0.0.1:${address.port}/ws`);
    client.on('message', (raw) => received.push(JSON.parse(raw.toString()) as { type: string; event?: OrderEvent }));
    await once(client, 'open');
    await waitFor(() => received.some((message) => message.type === 'welcome'));
    client.send(JSON.stringify({ type: 'subscribe', filters: { product: 'AAPL' } }));
    await waitFor(() => received.some((message) => message.type === 'subscription'));

    hub.broadcast(event);
    hub.broadcast({ ...event, eventId: 'ceb9aa60-9e10-43e8-b006-0f8c880c877c', payload: { ...event.payload, order: { ...event.payload.order, productName: 'MSFT' } } });
    await waitFor(() => received.filter((message) => message.type === 'event').length === 1);
    expect(received.filter((message) => message.type === 'event')[0]?.event?.payload.order.productName).toBe('AAPL');
  });
});

async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for WebSocket message');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
