import { randomUUID } from 'node:crypto';
import { orderSchema, type Order } from '../../domain/entities/order.js';
import type { DatabaseOrderChange, OrderEvent, OrderEventType } from '../../domain/events/order-events.js';

function normalizeOrder(input: Record<string, unknown>): Order {
  return orderSchema.parse({
    id: input.id,
    customerName: input.customer_name,
    productName: input.product_name,
    status: input.status,
    updatedAt: input.updated_at
  });
}

export class OrderEventFactory {
  public create(change: DatabaseOrderChange): OrderEvent[] {
    const order = normalizeOrder(change.order ?? change.previousOrder ?? {});
    const previousOrder = change.previousOrder ? normalizeOrder(change.previousOrder) : undefined;
    const types = this.typesFor(change.operation, order, previousOrder);
    return types.map((type) => ({
      eventId: randomUUID(),
      type,
      timestamp: change.occurredAt,
      version: 1,
      correlationId: `${change.transactionId}:${order.id}`,
      payload: { order, ...(previousOrder ? { previousOrder } : {}), source: 'postgres-trigger', transactionId: change.transactionId }
    }));
  }

  private typesFor(operation: DatabaseOrderChange['operation'], order: Order, previous?: Order): OrderEventType[] {
    if (operation === 'INSERT') return ['OrderCreated'];
    if (operation === 'DELETE') return ['OrderDeleted'];
    return previous?.status !== order.status ? ['OrderUpdated', 'OrderStatusChanged'] : ['OrderUpdated'];
  }
}
