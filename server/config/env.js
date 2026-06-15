'use strict';

/**
 * Конфигурация окружения.
 *
 * Загружает переменные из .env (через dotenv), валидирует обязательные значения
 * и приводит их к нужным типам. Если обязательная переменная отсутствует —
 * процесс падает с понятной ошибкой ещё до старта сервера (fail-fast).
 *
 * Секреты и строки подключения берутся только отсюда — не хардкодить по коду.
 */

require('dotenv').config();

const VALID_LOG_LEVELS = ['error', 'warn', 'info', 'debug'];

/**
 * Возвращает значение обязательной переменной окружения или бросает ошибку.
 * @param {string} name
 * @returns {string}
 */
function requireEnv(name) {
  const value = process.env[name];
  if (value === undefined || value === null || value.trim() === '') {
    throw new Error(
      `Не задана обязательная переменная окружения: ${name}. ` +
        `Скопируйте .env.example в .env и заполните значения.`,
    );
  }
  return value.trim();
}

/**
 * Парсит порт в число с проверкой диапазона.
 * @param {string|undefined} raw
 * @param {number} fallback
 * @returns {number}
 */
function parsePort(raw, fallback) {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Некорректное значение PORT: "${raw}". Ожидается целое число 1..65535.`);
  }
  return port;
}

/**
 * Нормализует уровень логирования.
 * @param {string|undefined} raw
 * @param {string} fallback
 * @returns {string}
 */
function parseLogLevel(raw, fallback) {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const level = raw.trim().toLowerCase();
  if (!VALID_LOG_LEVELS.includes(level)) {
    throw new Error(
      `Некорректное значение LOG_LEVEL: "${raw}". ` +
        `Допустимые значения: ${VALID_LOG_LEVELS.join(', ')}.`,
    );
  }
  return level;
}

const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePort(process.env.PORT, 3000),
  logLevel: parseLogLevel(process.env.LOG_LEVEL, 'info'),
  databaseUrl: requireEnv('DATABASE_URL'),
});

module.exports = { env, VALID_LOG_LEVELS };
