// logger.js – one pino instance for the whole app
import pino from 'pino';
import { config } from '../config/env.js';

export const logger = pino({
  level: config.logLevel,
  // Never write secrets to the logs, even by accident – even if a log line carries headers or a request body
  redact: {
    paths: [
      'req.headers.authorization', 'req.headers.cookie', 'req.headers["x-csrf-token"]', 'req.headers["x-origin-verify"]',
      'res.headers["set-cookie"]', 'headers.cookie', 'headers.authorization', 'headers["x-origin-verify"]',
      '*.password', '*.currentPassword', '*.newPassword', '*.confirmPassword', '*.passwordHash',
      '*.token', '*.resetToken', '*.csrfToken', '*.code', '*.resetCode', '*.sessionId',
      '*.pass', '*.smtpPass', '*.secret', '*.pepper', '*.databaseUrl', '*.originVerifySecret',
    ],
    censor: '[hidden]',
  },
  // Pretty, coloured lines in development; plain JSON lines in production (read by CloudWatch)
  transport: config.isProduction ? undefined : { target: 'pino-pretty', options: { colorize: true, singleLine: true, translateTime: 'SYS:HH:MM:ss' } },
});
