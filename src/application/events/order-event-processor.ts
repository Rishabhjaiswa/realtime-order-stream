import type { Logger } from 'pino';
import type { OrderEvent } from '../../domain/events/order-events.js';
import type { AppMetrics } from '../../infrastructure/metrics/app-metrics.js';
import type { WebSocketHub } from '../../infrastructure/websocket/websocket-hub.js';
import { EventReplayBuffer } from './event-replay-buffer.js';

/** Coalesces bursts of ordinary updates per order; lifecycle events stay immediate. */
export class OrderEventProcessor {
  private readonly pendingUpdates = new Map<string, OrderEvent>();
  private flushTimer: NodeJS.Timeout | undefined;
  public constructor(private readonly hub: WebSocketHub, private readonly replay: EventReplayBuffer, private readonly metrics: AppMetrics, private readonly logger: Logger) {}

  public async handle(event: OrderEvent): Promise<void> {
    if (event.type !== 'OrderUpdated') return this.deliver(event);
    this.pendingUpdates.set(event.payload.order.id, event);
    if (!this.flushTimer) this.flushTimer = setTimeout(() => void this.flush(), 10);
  }

  public async flush(): Promise<void> {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    const events = [...this.pendingUpdates.values()];
    this.pendingUpdates.clear();
    for (const event of events) await this.deliver(event);
  }

  private async deliver(event: OrderEvent): Promise<void> {
    const latencyMs = Math.max(0, Date.now() - Date.parse(event.timestamp));
    this.replay.add(event);
    this.hub.broadcast(event);
    this.metrics.markProcessed(latencyMs);
    this.logger.info({ eventId: event.eventId, eventType: event.type, correlationId: event.correlationId, eventLatencyMs: latencyMs, activeWebsockets: this.hub.connectedClients }, 'Order event processed');
  }
}
