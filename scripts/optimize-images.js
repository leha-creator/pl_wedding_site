/**
 * One-off скрипт оптимизации тяжёлых исходных фото в responsive-варианты.
 *
 * Исходники (мегабайтные .jpg/.PNG в корне) → public/images/<name>-<width>.<ext>
 * для ширин 480/768/1280, в форматах webp (основной) и jpg (фолбэк).
 *
 * Запуск: npm run images:optimize
 * Уровень логов: LOG_LEVEL=debug|info|warn|error (по умолчанию info).
 */
'use strict';

const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

// --- Лёгкий конфигурируемый логгер (без зависимости от server/) -------------
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const CURRENT = LEVELS[(process.env.LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;
const log = (level, msg, meta) => {
  if (LEVELS[level] < CURRENT) return;
  const line = `[optimize-images] ${level.toUpperCase()} ${msg}`;
  if (meta) console.log(line, meta);
  else console.log(line);
};

// --- Конфигурация -----------------------------------------------------------
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'images');
const WIDTHS = [480, 768, 1280];

// Исходные файлы и базовые имена для вывода (kebab-case).
const SOURCES = [
  { src: 'photo_1.jpg', name: 'photo-1' },
  { src: 'photo_2.jpg', name: 'photo-2' },
  { src: 'photo_3.jpg', name: 'photo-3' },
  { src: 'photo_4.jpg', name: 'photo-4' },
  { src: 'photo_place.PNG', name: 'photo-place' },
];

const fmtKB = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;

async function processSource({ src, name }) {
  const srcPath = path.join(ROOT, src);
  if (!fs.existsSync(srcPath)) {
    log('warn', `источник не найден, пропускаю: ${src}`);
    return;
  }

  const srcBytes = fs.statSync(srcPath).size;
  const meta = await sharp(srcPath).metadata();
  log('info', `обрабатываю ${src}`, {
    исходный: fmtKB(srcBytes),
    размеры: `${meta.width}x${meta.height}`,
  });

  for (const width of WIDTHS) {
    // Не апскейлим: ограничиваем целевую ширину шириной оригинала.
    const targetWidth = Math.min(width, meta.width);

    const webpPath = path.join(OUT_DIR, `${name}-${width}.webp`);
    const jpgPath = path.join(OUT_DIR, `${name}-${width}.jpg`);

    const base = sharp(srcPath).resize({ width: targetWidth, withoutEnlargement: true });

    const webpInfo = await base.clone().webp({ quality: 78 }).toFile(webpPath);
    const jpgInfo = await base.clone().jpeg({ quality: 80, mozjpeg: true }).toFile(jpgPath);

    log('info', `  → ${name}-${width}`, {
      webp: fmtKB(webpInfo.size),
      jpg: fmtKB(jpgInfo.size),
      ширина: webpInfo.width,
    });
  }
}

async function main() {
  log('info', `вывод в ${path.relative(ROOT, OUT_DIR)}, ширины: ${WIDTHS.join('/')}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  let ok = 0;
  for (const source of SOURCES) {
    try {
      await processSource(source);
      ok += 1;
    } catch (err) {
      log('error', `ошибка обработки ${source.src}: ${err.message}`);
    }
  }

  log('info', `готово: обработано ${ok}/${SOURCES.length} источников`);
}

main().catch((err) => {
  log('error', `фатальная ошибка: ${err.stack || err.message}`);
  process.exit(1);
});
