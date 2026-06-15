/**
 * Лёгкий статический сервер для визуального контроля лендинга (без БД).
 * Отдаёт только public/ — удобно для прогона через Playwright / Chrome DevTools.
 *
 * Запуск: npm run preview
 * Порт:   PREVIEW_PORT (по умолчанию 4173).
 */
'use strict';

const path = require('path');
const express = require('express');

const app = express();
const PORT = Number(process.env.PREVIEW_PORT) || 4173;
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

app.use(express.static(PUBLIC_DIR));

app.listen(PORT, () => {
  console.log(`[preview] статика из ${PUBLIC_DIR}`);
  console.log(`[preview] открыто на http://localhost:${PORT}`);
});
