'use strict';

/**
 * Простой структурированный логгер с управляемым уровнем.
 *
 * Уровень берётся из конфигурации окружения (LOG_LEVEL). Сообщения ниже
 * текущего уровня не выводятся. Формат — JSON-строка для удобного парсинга.
 *
 * Уровни (по возрастанию детализации): error < warn < info < debug.
 */

const { env } = require('./env');

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const currentLevel = LEVELS[env.logLevel] ?? LEVELS.info;

/**
 * Форматирует и выводит запись лога, если её уровень не ниже текущего.
 * @param {'error'|'warn'|'info'|'debug'} level
 * @param {string} message
 * @param {object} [meta] дополнительный структурированный контекст
 */
function log(level, message, meta) {
  if (LEVELS[level] > currentLevel) {
    return;
  }
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

const logger = {
  error: (message, meta) => log('error', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  info: (message, meta) => log('info', message, meta),
  debug: (message, meta) => log('debug', message, meta),
  level: env.logLevel,
};

module.exports = { logger };
