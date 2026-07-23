import WebSocket from 'ws';
import chalk from 'chalk';
import ora from 'ora';
import boxen from 'boxen';
import Table from 'cli-table3';

interface EventEnvelope {
  type: string;
  timestamp: string;
  payload: { order: { customerName: string; productName: string; status: string } };
}

const endpoint = process.env.WS_URL ?? 'ws://localhost:3000/ws';
let retryDelay = 500;
let clientId = 'connecting';
const spinner = ora({ text: 'Connecting to order stream…', color: 'cyan' }).start();

function renderHeader(): void {
  console.clear();
  console.log(boxen(chalk.cyan.bold(' ORDER FLOW // LIVE EVENT FEED ') + '\n' + chalk.dim(`endpoint: ${endpoint}  •  client: ${clientId}`), { padding: 1, borderColor: 'cyan', borderStyle: 'round' }));
}

function renderEvent(event: EventEnvelope, replay = false): void {
  const order = event.payload.order;
  const latency = Math.max(0, Date.now() - Date.parse(event.timestamp));
  const table = new Table({ head: ['Type', 'Timestamp', 'Status', 'Customer', 'Product', 'Latency'].map((value) => chalk.cyan(value)), colWidths: [22, 26, 14, 22, 22, 14] });
  table.push([event.type, new Date(event.timestamp).toISOString(), statusColor(order.status), order.customerName, order.productName, `${latency} ms`]);
  console.log(chalk.dim(replay ? 'REPLAY' : 'LIVE'), table.toString());
}

function statusColor(status: string): string {
  if (status === 'FILLED') return chalk.green(status);
  if (status === 'REJECTED' || status === 'CANCELLED') return chalk.red(status);
  return chalk.yellow(status);
}

function connect(): void {
  const socket = new WebSocket(endpoint, { perMessageDeflate: true });
  socket.on('open', () => { spinner.succeed(chalk.green('Connected — listening for order events')); retryDelay = 500; });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString()) as { type: string; clientId?: string; event?: EventEnvelope };
    if (message.type === 'welcome') { clientId = message.clientId ?? clientId; renderHeader(); return; }
    if ((message.type === 'event' || message.type === 'replay') && message.event) renderEvent(message.event, message.type === 'replay');
  });
  socket.on('close', () => {
    spinner.start(chalk.yellow(`Disconnected. Reconnecting in ${retryDelay}ms…`));
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(10_000, retryDelay * 2);
  });
  socket.on('error', () => undefined);
}

connect();
