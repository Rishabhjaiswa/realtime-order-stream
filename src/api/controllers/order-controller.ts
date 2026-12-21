import type { FastifyInstance, RawReplyDefaultExpression, RawRequestDefaultExpression, RawServerDefault } from 'fastify';
import type { Logger } from 'pino';
import { z } from 'zod';
import { createOrderSchema, listOrdersQuerySchema, updateOrderSchema } from '../../application/dto/order-dto.js';
import type { OrderService } from '../../application/services/order-service.js';

const paramsSchema = z.object({ id: z.string().uuid() });

type AppInstance = FastifyInstance<RawServerDefault, RawRequestDefaultExpression, RawReplyDefaultExpression, Logger>;

export function registerOrderController(app: AppInstance, service: OrderService): void {
  app.get('/orders', async (request) => {
    const query = listOrdersQuerySchema.parse(request.query);
    const orders = await service.list(query);
    return { data: orders };
  });

  app.get('/orders/:id', async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const order = await service.get(id);
    if (!order) return reply.code(404).send({ error: 'ORDER_NOT_FOUND' });
    return { data: order };
  });

  app.post('/orders', async (request, reply) => {
    const startedAt = performance.now();
    const order = await service.create(createOrderSchema.parse(request.body));
    request.log.info({ requestId: request.id, databaseLatencyMs: performance.now() - startedAt }, 'Order created');
    return reply.code(201).send({ data: order });
  });

  app.patch('/orders/:id', async (request) => {
    const { id } = paramsSchema.parse(request.params);
    const startedAt = performance.now();
    const order = await service.update(id, updateOrderSchema.parse(request.body));
    request.log.info({ requestId: request.id, databaseLatencyMs: performance.now() - startedAt }, 'Order updated');
    return { data: order };
  });

  app.delete('/orders/:id', async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    const startedAt = performance.now();
    await service.delete(id);
    request.log.info({ requestId: request.id, databaseLatencyMs: performance.now() - startedAt }, 'Order deleted');
    return reply.code(204).send();
  });
}
