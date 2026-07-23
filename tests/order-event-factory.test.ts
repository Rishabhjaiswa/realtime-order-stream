import { describe, expect, it } from 'vitest';
import { OrderEventFactory } from '../src/application/events/order-event-factory.js';

const id = 'd1d04d91-e38e-4512-8a88-50fd0dd4491d';
const change = (status: string, previousStatus = status) => ({
  operation: 'UPDATE' as const,
  order: { id, customer_name: 'Ada', product_name: 'AAPL', status, updated_at: '2026-07-23T10:00:00.000Z' },
  previousOrder: { id, customer_name: 'Ada', product_name: 'AAPL', status: previousStatus, updated_at: '2026-07-23T09:59:00.000Z' },
  occurredAt: '2026-07-23T10:00:00.000Z', transactionId: '123'
});

describe('OrderEventFactory', () => {
  it('emits a status event in addition to an update when status changes', () => {
    const events = new OrderEventFactory().create(change('FILLED', 'PENDING'));
    expect(events.map((event) => event.type)).toEqual(['OrderUpdated', 'OrderStatusChanged']);
    expect(events[0]?.correlationId).toBe(`123:${id}`);
  });

  it('does not emit a status event for non-status updates', () => {
    expect(new OrderEventFactory().create(change('PENDING')).map((event) => event.type)).toEqual(['OrderUpdated']);
  });
});
