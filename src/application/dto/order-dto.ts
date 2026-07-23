import { z } from 'zod';
import { orderStatusSchema } from '../../domain/entities/order.js';

const text = z.string().trim().min(1).max(160);
export const createOrderSchema = z.object({
  customerName: text,
  productName: text,
  status: orderStatusSchema.default('PENDING')
}).strict();

export const updateOrderSchema = createOrderSchema.partial().refine(
  (body) => Object.keys(body).length > 0,
  'At least one mutable order field is required'
);

export type CreateOrderDto = z.infer<typeof createOrderSchema>;
export type UpdateOrderDto = z.infer<typeof updateOrderSchema>;
