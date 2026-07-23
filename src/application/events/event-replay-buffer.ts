import type { OrderEvent } from '../../domain/events/order-events.js';

export class EventReplayBuffer {
  private readonly events: OrderEvent[] = [];
  public constructor(private readonly capacity: number) {}

  public add(event: OrderEvent): void {
    this.events.push(event);
    if (this.events.length > this.capacity) this.events.shift();
  }

  public latest(): readonly OrderEvent[] {
    return [...this.events];
  }
}
