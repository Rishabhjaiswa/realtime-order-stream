import type { OrderEvent } from '../../domain/events/order-events.js';

export type EventHandler = (event: OrderEvent) => Promise<void>;
export type EventMiddleware = (event: OrderEvent, next: () => Promise<void>) => Promise<void>;

export interface EventBus {
  publish(event: OrderEvent): Promise<void>;
  subscribe(handler: EventHandler): () => void;
  use(middleware: EventMiddleware): () => void;
  subscriberCount(): number;
}

export class InMemoryEventBus implements EventBus {
  private readonly handlers = new Set<EventHandler>();
  private readonly middleware = new Set<EventMiddleware>();

  public subscribe(handler: EventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  public use(middleware: EventMiddleware): () => void {
    this.middleware.add(middleware);
    return () => this.middleware.delete(middleware);
  }

  public subscriberCount(): number {
    return this.handlers.size;
  }

  public async publish(event: OrderEvent): Promise<void> {
    const handlers = [...this.handlers];
    const invoke = async (position: number): Promise<void> => {
      const current = [...this.middleware][position];
      if (current) return current(event, () => invoke(position + 1));
      await Promise.all(handlers.map((handler) => handler(event)));
    };
    await invoke(0);
  }
}
