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
  logger.error('ошибка простаивающего клиента pg.Pool', { message: err.message });
});

/**
 * Выполняет параметризованный SQL-запрос.
 * @param {string} text SQL с плейсхолдерами $1, $2, ...
 * @param {Array<unknown>} [params]
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const startedAt = process.hrtime.bigint();
  const result = await pool.query(text, params);
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  logger.debug('sql-запрос выполнен', {
    rows: result.rowCount,
    durationMs: Math.round(durationMs * 100) / 100,
  });
  return result;
}

/**
 * Проверяет доступность базы данных простым запросом.
 * @returns {Promise<boolean>}
 */
async function healthCheck() {
  await pool.query('SELECT 1');
  return true;
}

/**
 * Корректно закрывает пул (для graceful shutdown).
 * @returns {Promise<void>}
 */
async function close() {
  await pool.end();
  logger.info('пул соединений PostgreSQL закрыт');
}

module.exports = { pool, query, healthCheck, close };
