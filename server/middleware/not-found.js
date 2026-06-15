'use strict';

/**
 * Not-found middleware (404).
 *
 * Подключается ПОСЛЕ всех маршрутов. Любой необработанный путь попадает сюда
 * и возвращает структурированный JSON-ответ с кодом 404.
 */

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
function notFound(req, res) {
  res.status(404).json({ error: `Маршрут не найден: ${req.method} ${req.originalUrl}` });
}

module.exports = { notFound };
