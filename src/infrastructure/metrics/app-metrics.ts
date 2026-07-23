export interface MetricsSnapshot {
  connectedClients: number;
  eventsProcessed: number;
  eventsPerSecond: number;
  uptimeSeconds: number;
  memory: NodeJS.MemoryUsage;
  cpu: NodeJS.CpuUsage;
  averageProcessingLatencyMs: number;
}

export class AppMetrics {
  private readonly startedAt = process.hrtime.bigint();
  private eventsProcessed = 0;
  private totalProcessingLatencyMs = 0;
  private readonly eventTimes: number[] = [];

  public markProcessed(latencyMs: number): void {
    this.eventsProcessed += 1;
    this.totalProcessingLatencyMs += latencyMs;
    this.eventTimes.push(Date.now());
    this.pruneEvents();
  }

  public snapshot(connectedClients: number): MetricsSnapshot {
    this.pruneEvents();
    return {
      connectedClients,
      eventsProcessed: this.eventsProcessed,
      eventsPerSecond: this.eventTimes.length / 60,
      uptimeSeconds: Number(process.hrtime.bigint() - this.startedAt) / 1_000_000_000,
      memory: process.memoryUsage(),
      cpu: process.cpuUsage(),
      averageProcessingLatencyMs: this.eventsProcessed === 0 ? 0 : this.totalProcessingLatencyMs / this.eventsProcessed
    };
  }

  private pruneEvents(): void {
    const threshold = Date.now() - 60_000;
    while (this.eventTimes[0] !== undefined && this.eventTimes[0] < threshold) this.eventTimes.shift();
  }
}
