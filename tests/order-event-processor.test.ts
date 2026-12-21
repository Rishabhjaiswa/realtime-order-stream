import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { OrderEventProcessor } from '../src/application/events/order-event-processor.js';
import { EventReplayBuffer } from '../src/application/events/event-replay-buffer.js';
import { AppMetrics } from '../src/infrastructure/metrics/app-metrics.js';
import type { OrderEvent } from '../src/domain/events/order-events.js';
import type { WebSocketHub } from '../src/infrastructure/websocket/websocket-hub.js';

function makeEvent(type: OrderEvent['type'], id: string, customerName: string): OrderEvent {
  return {
    eventId: `evt-${type}-${customerName}`,
    type,
    timestamp: new Date().toISOString(),
    version: 1,
    correlationId: `tx:${id}`,
    payload: {
      source: 'postgres-trigger',
      transactionId: 'tx',
      order: { id, customerName, productName: 'AAPL', status: 'PENDING', updatedAt: new Date() }
    }
  };
}

describe('OrderEventProcessor', () => {
  it('delivers lifecycle events immediately and coalesces ordinary updates per order', async () => {
    const broadcast = vi.fn<(event: OrderEvent) => void>();
    const hub = { broadcast, connectedClients: 1 } as unknown as WebSocketHub;
    const replay = new EventReplayBuffer(10);
    const metrics = new AppMetrics();
    const processor = new OrderEventProcessor(hub, replay, metrics, pino({ enabled: false }));

    const orderId = '4c9c1c5c-9e17-4b76-9c94-2d4c10dcd36d';
    await processor.handle(makeEvent('OrderCreated', orderId, 'Ada'));
    expect(broadcast).toHaveBeenCalledTimes(1);

    await processor.handle(makeEvent('OrderUpdated', orderId, 'Ada v1'));
    await processor.handle(makeEvent('OrderUpdated', orderId, 'Ada v2'));
    expect(broadcast).toHaveBeenCalledTimes(1);

    await processor.flush();
    expect(broadcast).toHaveBeenCalledTimes(2);
    expect(broadcast.mock.calls[1]?.[0].payload.order.customerName).toBe('Ada v2');
    expect(metrics.snapshot(1).eventsProcessed).toBe(2);
  });
});
