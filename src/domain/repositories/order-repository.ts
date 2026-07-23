import type { Order, OrderStatus } from '../entities/order.js';

export interface CreateOrderInput {
  customerName: string;
  productName: string;
  status: OrderStatus;
}

export interface UpdateOrderInput {
  customerName?: string | undefined;
  productName?: string | undefined;
  status?: OrderStatus | undefined;
}

export interface OrderRepository {
  create(input: CreateOrderInput): Promise<Order>;
  findById(id: string): Promise<Order | null>;
  update(id: string, input: UpdateOrderInput): Promise<Order>;
  delete(id: string): Promise<Order>;
  ping(): Promise<void>;
}
