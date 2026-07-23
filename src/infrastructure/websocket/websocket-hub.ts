import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import type { Server } from 'node:http';
import type { Logger } from 'pino';
import type { OrderEvent } from '../../domain/events/order-events.js';

const subscriptionSchema = z.object({
  type: z.literal('subscribe'),
  filters: z.object({ status: z.string().max(40).optional(), customer: z.string().max(160).optional(), product: z.string().max(160).optional() }).strict()
}).strict();
const unsubscribeSchema = z.object({ type: z.literal('unsubscribe') }).strict();
const clientMessageSchema = z.union([subscriptionSchema, unsubscribeSchema]);
type Filters = z.infer<typeof subscriptionSchema>['filters'];

interface ClientSession {
  id: string;
  socket: WebSocket;
  alive: boolean;
  filters: Filters | undefined;
  windowStartedAt: number;
  sentInWindow: number;
}

export interface WebSocketHubOptions {
  path: string;
  heartbeatMs: number;
  maxEventsPerSecond: number;
  logger: Logger;
  replay: () => readonly OrderEvent[];
}

export class WebSocketHub {
  private readonly sessions = new Map<string, ClientSession>();
  private readonly server = new WebSocketServer({ noServer: true, perMessageDeflate: { threshold: 1_024 } });
  private heartbeatTimer: NodeJS.Timeout | undefined;

  public constructor(private readonly options: WebSocketHubOptions) {}
  public get connectedClients(): number { return this.sessions.size; }

  public attach(httpServer: Server): void {
    httpServer.on('upgrade', (request, socket, head) => {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname;
      if (path !== this.options.path) { socket.destroy(); return; }
      this.server.handleUpgrade(request, socket, head, (websocket) => this.accept(websocket));
    });
    this.heartbeatTimer = setInterval(() => this.heartbeat(), this.options.heartbeatMs);
  }

  public broadcast(event: OrderEvent): void {
    for (const session of this.sessions.values()) {
      if (this.matches(session.filters, event) && this.allowSend(session)) this.send(session.socket, { type: 'event', event });
    }
  }

  public async close(): Promise<void> {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    for (const session of this.sessions.values()) session.socket.close(1001, 'service shutting down');
    this.sessions.clear();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private accept(socket: WebSocket): void {
    const session: ClientSession = { id: randomUUID(), socket, alive: true, filters: undefined, windowStartedAt: Date.now(), sentInWindow: 0 };
    this.sessions.set(session.id, session);
    this.send(socket, { type: 'welcome', clientId: session.id, reconnect: { initialDelayMs: 500, maxDelayMs: 10_000 }, compression: true });
    for (const event of this.options.replay()) this.send(socket, { type: 'replay', event });
    socket.on('pong', () => { session.alive = true; });
    socket.on('message', (data) => this.handleMessage(session, data.toString()));
    socket.on('close', () => this.sessions.delete(session.id));
    socket.on('error', (error) => this.options.logger.debug({ err: error, clientId: session.id }, 'WebSocket client error'));
    this.options.logger.info({ clientId: session.id, activeWebsockets: this.connectedClients }, 'WebSocket client connected');
  }

  private handleMessage(session: ClientSession, raw: string): void {
    try {
      const message = clientMessageSchema.parse(JSON.parse(raw));
      session.filters = message.type === 'subscribe' ? message.filters : undefined;
      this.send(session.socket, { type: 'subscription', filters: session.filters ?? null });
    } catch (error) {
      this.send(session.socket, { type: 'error', code: 'INVALID_MESSAGE', message: 'Invalid subscription message' });
      this.options.logger.debug({ err: error, clientId: session.id }, 'Rejected invalid WebSocket message');
    }
  }

  private heartbeat(): void {
    for (const session of this.sessions.values()) {
      if (!session.alive) { session.socket.terminate(); this.sessions.delete(session.id); continue; }
      session.alive = false;
      session.socket.ping();
    }
  }

  private allowSend(session: ClientSession): boolean {
    const now = Date.now();
    if (now - session.windowStartedAt >= 1_000) { session.windowStartedAt = now; session.sentInWindow = 0; }
    session.sentInWindow += 1;
    return session.sentInWindow <= this.options.maxEventsPerSecond;
  }

  private matches(filters: Filters | undefined, event: OrderEvent): boolean {
    if (!filters) return true;
    const order = event.payload.order;
    return (!filters.status || order.status === filters.status)
      && (!filters.customer || order.customerName === filters.customer)
      && (!filters.product || order.productName === filters.product);
  }

  private send(socket: WebSocket, payload: unknown): void {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  }
}
