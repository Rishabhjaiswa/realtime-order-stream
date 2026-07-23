import { z } from 'zod';

export const orderStatuses = ['PENDING', 'ACCEPTED', 'REJECTED', 'FILLED', 'CANCELLED'] as const;
export const orderStatusSchema = z.enum(orderStatuses);

export const orderSchema = z.object({
  id: z.string().uuid(),
  customerName: z.string().min(1).max(160),
  productName: z.string().min(1).max(160),
  status: orderStatusSchema,
  updatedAt: z.coerce.date()
}).readonly();

export type Order = z.infer<typeof orderSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;
