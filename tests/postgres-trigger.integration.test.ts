import { Client } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';

const connectionString = process.env.DATABASE_URL;
const integration = connectionString ? describe : describe.skip;
const clients: Client[] = [];

afterEach(async () => { await Promise.all(clients.splice(0).map((client) => client.end())); });

integration('orders database trigger', () => {
  it('notifies a listening session when an order is inserted', async () => {
    const listener = new Client({ connectionString });
    const writer = new Client({ connectionString });
    clients.push(listener, writer);
    await listener.connect(); await writer.connect();
    const notified = new Promise<string>((resolve) => listener.once('notification', (message) => resolve(message.payload ?? '')));
    await listener.query('LISTEN orders_changed');
    await writer.query("INSERT INTO orders (customer_name, product_name, status) VALUES ('integration', 'AAPL', 'PENDING')");
    const payload = JSON.parse(await notified) as { operation: string; order: { customer_name: string } };
    expect(payload.operation).toBe('INSERT');
    expect(payload.order.customer_name).toBe('integration');
  });
});
