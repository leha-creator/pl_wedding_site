'use strict';

/**
 * Точка входа сервера.
 *
 * Загружает и валидирует конфигурацию окружения (модуль env падает при
 * отсутствии обязательных переменных), создаёт Express-приложение, начинает
 * слушать PORT и настраивает корректное завершение (graceful shutdown) и
 * обработку фатальных ошибок процесса.
 */

const { env } = require('./config/env');
const { logger } = require('./config/logger');
const { createApp } = require('./app');
const db = require('./db/pool');

const app = createApp();

const server = app.listen(env.port, () => {
  logger.info('сервер запущен', {
    port: env.port,
    env: env.nodeEnv,
    logLevel: env.logLevel,
  });
});

/**
 * Корректно завершает работу: перестаёт принимать соединения, закрывает пул БД.
 * @param {string} signal
 */
function shutdown(signal) {
  logger.info('получен сигнал завершения, останавливаю сервер', { signal });

  server.close(async () => {
    try {
      await db.close();
      logger.info('завершение выполнено корректно');
      process.exit(0);
    } catch (err) {
      logger.error('ошибка при закрытии ресурсов', { message: err.message });
      process.exit(1);
    }
  });

  // Принудительное завершение, если корректное затянулось.
  setTimeout(() => {
    logger.error('таймаут корректного завершения, принудительный выход');
    process.exit(1);
  }, 10000).unref();
}

['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, () => shutdown(signal));
});

process.on('unhandledRejection', (reason) => {
  logger.error('необработанный rejection промиса', {
    message: reason instanceof Error ? reason.message : String(reason),
  });
});

process.on('uncaughtException', (err) => {
  logger.error('необработанное исключение, аварийное завершение', {
    message: err.message,
    stack: err.stack,
  });
  process.exit(1);
});

module.exports = { server };
