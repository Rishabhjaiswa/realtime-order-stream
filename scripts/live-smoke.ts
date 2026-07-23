import { once } from 'node:events';
import WebSocket from 'ws';
import { createRealtimeRuntime } from '../src/bootstrap.js';
import { config } from '../src/config/env.js';

interface SocketMessage {
  type: string;
  event?: { type: string; payload: { order: { customerName: string; productName: string; status: string } } };
}

async function main(): Promise<void> {
  const runtime = await createRealtimeRuntime(config);
  let socket: WebSocket | undefined;
  try {
    await runtime.start();
    await runtime.app.listen({ port: 0, host: '127.0.0.1' });
    const address = runtime.app.server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener address');
    const messages: SocketMessage[] = [];
    socket = new WebSocket(`ws://127.0.0.1:${address.port}${config.WS_PATH}`);
    socket.on('message', (raw) => messages.push(JSON.parse(raw.toString()) as SocketMessage));
    await once(socket, 'open');
    await waitFor(() => messages.some((message) => message.type === 'welcome'));

    const response = await fetch(`http://127.0.0.1:${address.port}/orders`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customerName: 'smoke-test', productName: 'AAPL', status: 'PENDING' })
    });
    if (response.status !== 201) throw new Error(`Expected 201, received ${response.status}`);
    await waitFor(() => messages.some((message) => message.type === 'event' && message.event?.type === 'OrderCreated'));
    const health = await fetch(`http://127.0.0.1:${address.port}/health`).then((result) => result.json() as Promise<{ status: string }>);
    if (health.status !== 'ok') throw new Error(`Expected healthy runtime, received ${health.status}`);
    console.log('Live smoke passed: REST write, trigger notification, listener, event bus, WebSocket, health.');
  } finally {
    socket?.close();
    await runtime.close();
  }
}

async function waitFor(predicate: () => boolean, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for realtime event');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
