'use strict';

const crypto = require('crypto');

const { env } = require('../config/env');
const { logger } = require('../config/logger');

const DEFAULT_REALM = 'Pavel Elizabeth Admin';

/**
 * Создаёт Basic Auth middleware для закрытой admin-зоны.
 * @param {{
 *   username?: string|null,
 *   password?: string|null,
 *   realm?: string,
 * }} [options]
 * @returns {import('express').RequestHandler}
 */
function createAdminAuthMiddleware(options = {}) {
  const username = options.username !== undefined ? normalizeCredential(options.username) : env.adminUser;
  const password = options.password !== undefined ? normalizeCredential(options.password) : env.adminPassword;
  const realm = options.realm || DEFAULT_REALM;

  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    logger.debug('[AdminAuth.check] проверка доступа к админке начата', {
      method: req.method,
      path: req.originalUrl,
      hasConfig: Boolean(username && password),
      hasHeader: Boolean(req.headers.authorization),
    });

    if (!username || !password) {
      logger.warn('[AdminAuth.check] доступ к админке отклонён: отсутствует конфигурация', {
        method: req.method,
        path: req.originalUrl,
        reason: 'missing_admin_config',
        durationMs: getDurationMs(startedAt),
      });
      res.status(503).json({ error: 'Админ-панель не настроена' });
      return;
    }

    const parsed = parseBasicAuth(req.headers.authorization);
    if (!parsed) {
      rejectUnauthorized(res, realm);
      logger.warn('[AdminAuth.check] доступ к админке отклонён', {
        method: req.method,
        path: req.originalUrl,
        reason: 'missing_credentials',
        durationMs: getDurationMs(startedAt),
      });
      return;
    }

    if (!credentialsMatch(parsed, { username, password })) {
      rejectUnauthorized(res, realm);
      logger.warn('[AdminAuth.check] доступ к админке отклонён', {
        method: req.method,
        path: req.originalUrl,
        reason: 'invalid_credentials',
        durationMs: getDurationMs(startedAt),
      });
      return;
    }

    logger.info('[AdminAuth.check] доступ к админке разрешён', {
      method: req.method,
      path: req.originalUrl,
      durationMs: getDurationMs(startedAt),
    });
    next();
  };
}

/**
 * @param {string|undefined} header
 * @returns {{ username: string, password: string }|null}
 */
function parseBasicAuth(header) {
  if (typeof header !== 'string' || !header.startsWith('Basic ')) {
    return null;
  }

  try {
    const decoded = Buffer.from(header.slice('Basic '.length), 'base64').toString('utf8');
    const separatorIndex = decoded.indexOf(':');
    if (separatorIndex < 0) {
      return null;
    }
    return {
      username: decoded.slice(0, separatorIndex),
      password: decoded.slice(separatorIndex + 1),
    };
  } catch (err) {
    logger.debug('[AdminAuth.parseBasicAuth] некорректный заголовок авторизации', {
      name: err.name,
    });
    return null;
  }
}

/**
 * @param {{ username: string, password: string }} provided
 * @param {{ username: string, password: string }} expected
 * @returns {boolean}
 */
function credentialsMatch(provided, expected) {
  return safeEqual(provided.username, expected.username) && safeEqual(provided.password, expected.password);
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) {
    crypto.timingSafeEqual(leftBuffer, leftBuffer);
    return false;
  }
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function normalizeCredential(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim();
  return normalized === '' ? null : normalized;
}

function rejectUnauthorized(res, realm) {
  res.set('WWW-Authenticate', `Basic realm="${realm}", charset="UTF-8"`);
  res.status(401).json({ error: 'Требуется авторизация' });
}

function getDurationMs(startedAt) {
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
  return Math.round(durationMs * 100) / 100;
}

module.exports = {
  createAdminAuthMiddleware,
  parseBasicAuth,
  credentialsMatch,
};
