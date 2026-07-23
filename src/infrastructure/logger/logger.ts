import pino, { type Logger } from 'pino';
import type { AppConfig } from '../../config/env.js';

export function createLogger(config: AppConfig): Logger {
  const common = {
    level: config.LOG_LEVEL,
    base: { service: 'realtime-order-stream', version: config.APP_VERSION }
  };
  if (config.NODE_ENV === 'development') {
    return pino({ ...common, transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard', singleLine: true } } });
  }
  return pino(common);
}
