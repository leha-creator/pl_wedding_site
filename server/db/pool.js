'use strict';

/**
 * Пул подключений к PostgreSQL.
 *
 * Создаёт единственный экземпляр pg.Pool из DATABASE_URL и переиспользует его
 * во всех репозиториях. Параметризованные запросы выполняются через pool.query.
 *
 * Соединение НЕ открывается при импорте модуля — pg.Pool создаёт реальные
 * соединения лениво, при первом запросе. Для явной проверки доступности БД
 * предусмотрена функция healthCheck().
 */

const { Pool } = require('pg');
const { env } = require('../config/env');
const { logger } = require('../config/logger');

const pool = new Pool({ connectionString: env.databaseUrl });

pool.on('error', (err) => {
  // Ошибка простаивающего клиента в пуле — логируем, но не роняем процесс.
  logger.error('[db.pool] ошибка простаивающего клиента pg.Pool', {
    name: err.name,
    code: err.code,
  });
});

/**
 * Выполняет параметризованный SQL-запрос.
 * @param {string} text SQL с плейсхолдерами $1, $2, ...
 * @param {Array<unknown>} [params]
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const startedAt = process.hrtime.bigint();
  try {
    const result = await pool.query(text, params);
    const durationMs = getDurationMs(startedAt);
    logger.debug('[db.query] sql-запрос выполнен', {
      rows: result.rowCount,
      durationMs,
    });
    return result;
  } catch (err) {
    const durationMs = getDurationMs(startedAt);
    logger.error('[db.query] ошибка sql-запроса', {
      durationMs,
      name: err.name,
      code: err.code,
    });
    throw err;
  }
}

/**
 * Проверяет доступность базы данных простым запросом.
 * @returns {Promise<{ ok: true, durationMs: number }>}
 */
async function healthCheck() {
  const startedAt = process.hrtime.bigint();
  await pool.query('SELECT 1');
  return { ok: true, durationMs: getDurationMs(startedAt) };
}

/**
 * Выполняет несколько параметризованных запросов в одной транзакции.
 * @template T
 * @param {(client: { query: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult> }) => Promise<T>} callback
 * @returns {Promise<T>}
 */
async function withTransaction(callback) {
  if (typeof callback !== 'function') {
    throw new TypeError('withTransaction ожидает callback-функцию');
  }

  const client = await pool.connect();
  const transactionStartedAt = process.hrtime.bigint();

  logger.debug('[db.withTransaction] транзакция начата');

  try {
    await client.query('BEGIN');

    const transactionClient = {
      async query(text, params) {
        const queryStartedAt = process.hrtime.bigint();
        const result = await client.query(text, params);
        logger.debug('[db.withTransaction] sql-запрос транзакции выполнен', {
          rows: result.rowCount,
          durationMs: getDurationMs(queryStartedAt),
        });
        return result;
      },
    };

    const result = await callback(transactionClient);
    await client.query('COMMIT');

    logger.debug('[db.withTransaction] транзакция зафиксирована', {
      durationMs: getDurationMs(transactionStartedAt),
    });
    return result;
  } catch (err) {
    await rollbackTransaction(client, err);
    logger.error('[db.withTransaction] транзакция откатилась', {
      durationMs: getDurationMs(transactionStartedAt),
      name: err.name,
      code: err.code,
    });
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Корректно закрывает пул (для graceful shutdown).
 * @returns {Promise<void>}
 */
async function close() {
  await pool.end();
  logger.info('пул соединений PostgreSQL закрыт');
}

/**
 * @param {bigint} startedAt
 * @returns {number}
 */
function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

/**
 * @param {import('pg').PoolClient} client
 * @param {Error} originalError
 * @returns {Promise<void>}
 */
async function rollbackTransaction(client, originalError) {
  try {
    await client.query('ROLLBACK');
  } catch (rollbackError) {
    logger.error('[db.withTransaction] ошибка отката транзакции', {
      name: rollbackError.name,
      code: rollbackError.code,
      originalName: originalError.name,
      originalCode: originalError.code,
    });
  }
}

module.exports = { pool, query, healthCheck, withTransaction, close };
