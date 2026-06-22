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

/**
 * Нормализует опциональный секрет: пустая строка считается отсутствующим значением.
 * @param {string|undefined} raw
 * @returns {string|null}
 */
function parseOptionalSecret(raw) {
  if (raw === undefined || raw === null || raw.trim() === '') {
    return null;
  }
  return raw.trim();
}

/**
 * Нормализует Telegram-конфигурацию уведомлений.
 * Оба значения опциональны только вместе: частичная конфигурация почти всегда
 * означает ошибку деплоя, поэтому сервер падает до старта с понятным сообщением.
 * @param {{ botToken?: string, chatId?: string }} raw
 * @returns {{ telegramBotToken: string|null, telegramChatId: string|null }}
 */
function parseTelegramConfig(raw) {
  const telegramBotToken = parseOptionalSecret(raw.botToken);
  const telegramChatId = parseOptionalSecret(raw.chatId);

  if ((telegramBotToken && !telegramChatId) || (!telegramBotToken && telegramChatId)) {
    throw new Error(
      'Некорректная Telegram-конфигурация: задайте обе переменные ' +
        'TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID либо оставьте обе пустыми.',
    );
  }

  return { telegramBotToken, telegramChatId };
}

const telegramConfig = parseTelegramConfig({
  botToken: process.env.TELEGRAM_BOT_TOKEN,
  chatId: process.env.TELEGRAM_CHAT_ID,
});

const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePort(process.env.PORT, 3000),
  logLevel: parseLogLevel(process.env.LOG_LEVEL, 'info'),
  databaseUrl: requireEnv('DATABASE_URL'),
  adminUser: parseOptionalSecret(process.env.ADMIN_USER),
  adminPassword: parseOptionalSecret(process.env.ADMIN_PASSWORD),
  telegramBotToken: telegramConfig.telegramBotToken,
  telegramChatId: telegramConfig.telegramChatId,
});

module.exports = {
  env,
  VALID_LOG_LEVELS,
  parseOptionalSecret,
  parsePort,
  parseLogLevel,
  parseTelegramConfig,
};
