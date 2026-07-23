import type { CreateOrderDto, UpdateOrderDto } from '../dto/order-dto.js';
import type { Order } from '../../domain/entities/order.js';
import type { OrderRepository } from '../../domain/repositories/order-repository.js';

/** Writes only. The trigger is the sole producer of realtime events. */
export class OrderService {
  public constructor(private readonly repository: OrderRepository) {}
  public create(input: CreateOrderDto): Promise<Order> { return this.repository.create(input); }
  public get(id: string): Promise<Order | null> { return this.repository.findById(id); }
  public update(id: string, input: UpdateOrderDto): Promise<Order> { return this.repository.update(id, input); }
  public delete(id: string): Promise<Order> { return this.repository.delete(id); }
}
