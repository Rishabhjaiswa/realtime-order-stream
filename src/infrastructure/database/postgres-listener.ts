import { Client, type Notification } from 'pg';
import type { Logger } from 'pino';
import { databaseOrderChangeSchema, type DatabaseOrderChange } from '../../domain/events/order-events.js';

export interface PostgresListenerOptions {
  connectionString: string;
  channel: string;
  logger: Logger;
  onChange(change: DatabaseOrderChange): Promise<void>;
}

export class PostgresOrderListener {
  private client: Client | undefined;
  private reconnectTimer: NodeJS.Timeout | undefined;
  private stopped = false;
  private attempts = 0;
  private isListening = false;

  public constructor(private readonly options: PostgresListenerOptions) {}
  public get healthy(): boolean { return this.isListening; }

  public async start(): Promise<void> {
    this.stopped = false;
    await this.connect();
  }

  public async stop(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.isListening = false;
    const client = this.client;
    this.client = undefined;
    if (client) await client.end().catch(() => undefined);
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new Client({ connectionString: this.options.connectionString, application_name: 'realtime-order-listener' });
    this.client = client;
    client.on('notification', (notification) => void this.handleNotification(notification));
    client.on('error', (error) => this.handleDisconnect(client, error));
    client.on('end', () => this.handleDisconnect(client, new Error('PostgreSQL listener connection ended')));
    try {
      await client.connect();
      await client.query(`LISTEN ${this.options.channel}`);
      this.attempts = 0;
      this.isListening = true;
      this.options.logger.info({ channel: this.options.channel }, 'PostgreSQL LISTEN established');
    } catch (error) {
      this.handleDisconnect(client, error instanceof Error ? error : new Error('listener connection failure'));
    }
  }

  private async handleNotification(notification: Notification): Promise<void> {
    if (notification.channel !== this.options.channel || !notification.payload) return;
    try {
      const change = databaseOrderChangeSchema.parse(JSON.parse(notification.payload));
      await this.options.onChange(change);
    } catch (error) {
      this.options.logger.error({ err: error, payload: notification.payload }, 'Discarded invalid PostgreSQL notification');
    }
  }

  private handleDisconnect(client: Client, error: Error): void {
    if (this.stopped || this.reconnectTimer || this.client !== client) return;
    this.isListening = false;
    this.client = undefined;
    void client.end().catch(() => undefined);
    this.attempts += 1;
    const delay = Math.min(30_000, 250 * 2 ** Math.min(this.attempts, 7));
    this.options.logger.warn({ err: error, delay, attempts: this.attempts }, 'PostgreSQL listener disconnected; retrying');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect();
    }, delay);
  }
}
