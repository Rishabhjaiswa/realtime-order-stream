import { describe, expect, it } from 'vitest';
import { InMemoryEventBus } from '../src/application/events/event-bus.js';
import type { OrderEvent } from '../src/domain/events/order-events.js';

const event: OrderEvent = {
  eventId: 'a7db0f93-0492-4d0e-901d-c8584c2b8fad', type: 'OrderCreated', timestamp: new Date().toISOString(), version: 1, correlationId: 'tx:order',
  payload: { source: 'postgres-trigger', transactionId: 'tx', order: { id: '4c9c1c5c-9e17-4b76-9c94-2d4c10dcd36d', customerName: 'Ada', productName: 'AAPL', status: 'PENDING', updatedAt: new Date() } }
};

describe('InMemoryEventBus', () => {
  it('runs middleware around all subscribers and supports unsubscribe', async () => {
    const bus = new InMemoryEventBus();
    const trace: string[] = [];
    bus.use(async (_event, next) => { trace.push('before'); await next(); trace.push('after'); });
    const unsubscribe = bus.subscribe(async () => { trace.push('handler'); });
    await bus.publish(event);
    unsubscribe();
    await bus.publish(event);
    expect(trace).toEqual(['before', 'handler', 'after', 'before', 'after']);
    expect(bus.subscriberCount()).toBe(0);
  });
});
