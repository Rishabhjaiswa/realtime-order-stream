import { describe, expect, it } from 'vitest';
import { EventReplayBuffer } from '../src/application/events/event-replay-buffer.js';
import type { OrderEvent } from '../src/domain/events/order-events.js';

function event(id: string): OrderEvent {
  return { eventId: id, type: 'OrderCreated', timestamp: new Date().toISOString(), version: 1, correlationId: id, payload: { source: 'postgres-trigger', transactionId: id, order: { id: '4c9c1c5c-9e17-4b76-9c94-2d4c10dcd36d', customerName: 'Ada', productName: 'AAPL', status: 'PENDING', updatedAt: new Date() } } };
}

describe('EventReplayBuffer', () => {
  it('keeps only the newest bounded events', () => {
    const replay = new EventReplayBuffer(2);
    replay.add(event('one')); replay.add(event('two')); replay.add(event('three'));
    expect(replay.latest().map((item) => item.eventId)).toEqual(['two', 'three']);
  });
});
