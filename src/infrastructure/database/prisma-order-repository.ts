import { PrismaClient } from '@prisma/client';
import type { Order } from '../../domain/entities/order.js';
import type { CreateOrderInput, ListOrdersFilter, OrderRepository, UpdateOrderInput } from '../../domain/repositories/order-repository.js';

function toDomain(row: { id: string; customerName: string; productName: string; status: string; updatedAt: Date }): Order {
  return { ...row, status: row.status as Order['status'] };
}

export class PrismaOrderRepository implements OrderRepository {
  public constructor(private readonly prisma: PrismaClient) {}
  public async create(input: CreateOrderInput): Promise<Order> { return toDomain(await this.prisma.order.create({ data: input })); }
  public async findById(id: string): Promise<Order | null> {
    const row = await this.prisma.order.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }
  public async findMany(filter: ListOrdersFilter = {}): Promise<Order[]> {
    const where: { status?: string; customerName?: string; productName?: string } = {};
    if (filter.status !== undefined) where.status = filter.status;
    if (filter.customerName !== undefined) where.customerName = filter.customerName;
    if (filter.productName !== undefined) where.productName = filter.productName;
    const rows = await this.prisma.order.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: filter.limit ?? 50
    });
    return rows.map(toDomain);
  }
  public async update(id: string, input: UpdateOrderInput): Promise<Order> {
    const data: { customerName?: string; productName?: string; status?: string } = {};
    if (input.customerName !== undefined) data.customerName = input.customerName;
    if (input.productName !== undefined) data.productName = input.productName;
    if (input.status !== undefined) data.status = input.status;
    return toDomain(await this.prisma.order.update({ where: { id }, data }));
  }
  public async delete(id: string): Promise<Order> { return toDomain(await this.prisma.order.delete({ where: { id } })); }
  public async ping(): Promise<void> { await this.prisma.$queryRaw`SELECT 1`; }
}
