'use strict';

/**
 * Error-handler middleware.
 *
 * Централизованная обработка ошибок Express. Подключается ПОСЛЕДНИМ (после
 * маршрутов и not-found). Формирует структурированный JSON-ответ
 * `{ "error": "<сообщение>" }` с корректным HTTP-статусом.
 *
 * Источник статуса: err.status или err.statusCode (по умолчанию 500).
 * При статусе 5xx сообщение клиенту обобщается, чтобы не утекали внутренние
 * детали; полный текст пишется в лог.
 */

const { logger } = require('../config/logger');

/**
 * @param {Error & { status?: number, statusCode?: number }} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} _next
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;

  if (status >= 500) {
    logger.error('необработанная ошибка запроса', {
      method: req.method,
      path: req.originalUrl,
      message: err.message,
      stack: err.stack,
    });
  } else {
    logger.warn('ошибка запроса', {
      method: req.method,
      path: req.originalUrl,
      status,
      message: err.message,
    });
  }

  const clientMessage = status >= 500 ? 'Внутренняя ошибка сервера' : err.message;
  res.status(status).json({ error: clientMessage });
}

module.exports = { errorHandler };
