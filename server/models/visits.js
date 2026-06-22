'use strict';

/**
 * Модельный контракт агрегированного счётчика посещений.
 *
 * Счётчик хранит только общее число загрузок лендинга. Он не описывает и не
 * предполагает хранение IP, user-agent, cookie, referer или истории визитов.
 *
 * @typedef {object} VisitSummary
 * @property {number} totalVisits Общее число засчитанных загрузок лендинга.
 * @property {Date|string|null} updatedAt Время последнего изменения счётчика.
 */

const VISIT_STATS_SINGLETON_ID = 1;
const TRACKABLE_VISIT_PATHS = Object.freeze(['/', '/index.html']);

/**
 * Проверяет, относится ли путь к загрузке основного лендинга.
 * @param {unknown} path
 * @returns {boolean}
 */
function isTrackableVisitPath(path) {
  return typeof path === 'string' && TRACKABLE_VISIT_PATHS.includes(path);
}

module.exports = {
  VISIT_STATS_SINGLETON_ID,
  TRACKABLE_VISIT_PATHS,
  isTrackableVisitPath,
};
