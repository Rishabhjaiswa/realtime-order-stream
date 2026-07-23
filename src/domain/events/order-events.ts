import { z } from 'zod';
import type { Order } from '../entities/order.js';

export const orderEventTypes = ['OrderCreated', 'OrderUpdated', 'OrderDeleted', 'OrderStatusChanged'] as const;
export type OrderEventType = (typeof orderEventTypes)[number];

export interface DomainEvent<TPayload> {
  readonly eventId: string;
  readonly type: OrderEventType;
  readonly timestamp: string;
  readonly version: 1;
  readonly correlationId: string;
  readonly payload: TPayload;
}

export interface OrderEventPayload {
  readonly order: Order;
  readonly previousOrder?: Order;
  readonly source: 'postgres-trigger';
  readonly transactionId: string;
}

export type OrderEvent = DomainEvent<OrderEventPayload>;

export const databaseOrderChangeSchema = z.object({
  operation: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  order: z.record(z.unknown()).nullable(),
  previousOrder: z.record(z.unknown()).nullable(),
  occurredAt: z.string().datetime({ offset: true }),
  transactionId: z.string().min(1)
});

export type DatabaseOrderChange = z.infer<typeof databaseOrderChangeSchema>;
