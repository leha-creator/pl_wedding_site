(function (root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
    return;
  }

  root.AdminPanel = factory();
  if (root.document) {
    root.AdminPanel.onReady(function () {
      root.AdminPanel.initAdminPanel(root.document, root);
    });
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
  function onReady(fn) {
    if (typeof document === 'undefined') return;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
      return;
    }
    fn();
  }

  function initAdminPanel(doc, env) {
    env = env || (typeof window !== 'undefined' ? window : {});
    var logger = createLogger(env);
    var elements = getElements(doc);

    if (!elements.body || !elements.state) {
      logger.warn('admin UI не найден');
      return;
    }

    doc.documentElement.classList.remove('no-js');
    logger.debug('инициализация admin panel');

    if (elements.refreshButton) {
      elements.refreshButton.addEventListener('click', function () {
        loadAdminData(env, elements, logger);
      });
    }

    loadAdminData(env, elements, logger);
  }

  async function loadAdminData(env, elements, logger) {
    setLoading(elements, true);
    setState(elements, 'Загрузка…', '');
    logger.debug('загрузка данных админки начата');

    try {
      var responsesPayload = await requestJson(env, '/api/admin/responses');
      var summary = await requestJson(env, '/api/admin/summary');
      var responses = Array.isArray(responsesPayload.responses) ? responsesPayload.responses : [];

      renderSummary(elements, summary, responses);
      renderResponses(elements, responses);
      setState(elements, responses.length === 0 ? 'Анкет пока нет' : '', '');
      logger.info('данные админки загружены', {
        responseCount: responses.length,
        totalResponses: summary.totalResponses,
        totalGuests: summary.totalGuests,
        totalVisits: summary.totalVisits,
      });
    } catch (err) {
      renderSummary(elements, {}, []);
      clearResponses(elements);
      setState(elements, getErrorMessage(err), 'error');
      logger.error('ошибка загрузки данных админки', safeErrorMeta(err));
    } finally {
      setLoading(elements, false);
    }
  }

  async function requestJson(env, url) {
    var response = await env.fetch(url, {
      headers: { accept: 'application/json' },
      credentials: 'same-origin',
    });
    var body = null;
    try {
      body = await response.json();
    } catch (err) {
      body = null;
    }

    if (!response.ok) {
      var error = new Error(body && body.error ? body.error : 'Ошибка запроса');
      error.status = response.status;
      throw error;
    }
    return body;
  }

  function renderSummary(elements, summary, responses) {
    var safeSummary = summary || {};
    var responseCount = Number.isFinite(safeSummary.totalResponses)
      ? safeSummary.totalResponses
      : responses.length;
    var totalGuests = Number.isFinite(safeSummary.totalGuests)
      ? safeSummary.totalGuests
      : countGuests(responses);

    setText(elements.responsesCount, formatCount(responseCount, ['анкета', 'анкеты', 'анкет']));
    setText(elements.guestsCount, formatCount(totalGuests, ['гость', 'гостя', 'гостей']));
    setText(elements.childrenCount, String(Number(safeSummary.childGuests || countChildren(responses))));
    setText(elements.visitsCount, String(Number(safeSummary.totalVisits || 0)));
    setText(elements.visitsUpdated, safeSummary.visitsUpdatedAt
      ? 'Обновлено ' + formatDateTime(safeSummary.visitsUpdatedAt)
      : '');
  }

  function renderResponses(elements, responses) {
    clearResponses(elements);

    if (!responses.length) {
      if (elements.tableWrap) elements.tableWrap.hidden = true;
      return;
    }

    responses.forEach(function (response) {
      var normalized = normalizeResponse(response);
      var row = elements.body.ownerDocument.createElement('tr');

      appendCell(row, 'Телефон', normalized.contactPhone || '—');
      appendCell(row, 'Гости', formatGuests(normalized.guests));
      appendCell(row, 'Обновлено', formatDateTime(normalized.updatedAt));
      elements.body.appendChild(row);
    });

    if (elements.tableWrap) elements.tableWrap.hidden = false;
  }

  function appendCell(row, label, value) {
    var cell = row.ownerDocument.createElement('td');
    cell.dataset.label = label;
    cell.textContent = value;
    row.appendChild(cell);
  }

  function clearResponses(elements) {
    if (elements.body) elements.body.textContent = '';
    if (elements.tableWrap) elements.tableWrap.hidden = true;
  }

  function normalizeResponse(response) {
    return {
      id: Number(response && response.id),
      token: response && response.token ? String(response.token) : '',
      contactPhone: normalizeText(response && response.contactPhone),
      guests: Array.isArray(response && response.guests)
        ? response.guests.map(normalizeGuest).sort(compareGuests)
        : [],
      createdAt: response && response.createdAt,
      updatedAt: response && response.updatedAt,
    };
  }

  function normalizeGuest(guest) {
    return {
      displayOrder: Number(guest && guest.displayOrder) || 0,
      fullName: normalizeText(guest && guest.fullName) || 'Без имени',
      isChild: Boolean(guest && guest.isChild),
    };
  }

  function compareGuests(left, right) {
    return left.displayOrder - right.displayOrder;
  }

  function formatGuests(guests) {
    if (!Array.isArray(guests) || guests.length === 0) {
      return '—';
    }
    return guests.map(function (guest) {
      return guest.fullName + (guest.isChild ? ' (ребёнок)' : '');
    }).join('\n');
  }

  function formatDateTime(value) {
    if (!value) return '—';
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatCount(value, forms) {
    var count = Number(value) || 0;
    var abs = Math.abs(count) % 100;
    var last = abs % 10;
    var form = forms[2];
    if (abs < 11 || abs > 14) {
      if (last === 1) form = forms[0];
      else if (last >= 2 && last <= 4) form = forms[1];
    }
    return count + ' ' + form;
  }

  function countGuests(responses) {
    return responses.reduce(function (sum, response) {
      return sum + (Array.isArray(response.guests) ? response.guests.length : 0);
    }, 0);
  }

  function countChildren(responses) {
    return responses.reduce(function (sum, response) {
      if (!Array.isArray(response.guests)) return sum;
      return sum + response.guests.filter(function (guest) {
        return guest.isChild === true;
      }).length;
    }, 0);
  }

  function createLogger(env) {
    var levelName = 'info';
    try {
      levelName = ((env.localStorage && env.localStorage.getItem('LOG_LEVEL')) || 'info').toLowerCase();
    } catch (e) {
      levelName = 'info';
    }
    var current = LEVELS[levelName] || LEVELS.info;

    return {
      debug: createLogMethod(env, current, 'debug'),
      info: createLogMethod(env, current, 'info'),
      warn: createLogMethod(env, current, 'warn'),
      error: createLogMethod(env, current, 'error'),
    };
  }

  function createLogMethod(env, current, level) {
    return function log(message, meta) {
      if (LEVELS[level] < current || !env.console) return;
      var prefix = '[AdminPanel.' + level.toUpperCase() + '] ' + message;
      if (meta !== undefined) env.console.log(prefix, meta);
      else env.console.log(prefix);
    };
  }

  function getElements(doc) {
    return {
      body: doc.getElementById('responses-body'),
      tableWrap: doc.getElementById('responses-table-wrap'),
      state: doc.getElementById('admin-state'),
      refreshButton: doc.getElementById('refresh-button'),
      responsesCount: doc.getElementById('responses-count'),
      guestsCount: doc.getElementById('guests-count'),
      childrenCount: doc.getElementById('children-count'),
      visitsCount: doc.getElementById('visits-count'),
      visitsUpdated: doc.getElementById('visits-updated'),
    };
  }

  function setLoading(elements, loading) {
    if (elements.refreshButton) elements.refreshButton.disabled = loading;
  }

  function setState(elements, message, type) {
    if (!elements.state) return;
    elements.state.textContent = message || '';
    elements.state.hidden = !message;
    elements.state.classList.toggle('is-error', type === 'error');
  }

  function setText(element, text) {
    if (element) element.textContent = text;
  }

  function normalizeText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function getErrorMessage(err) {
    if (err && err.status === 401) return 'Нужна авторизация для просмотра админки';
    if (err && err.status === 503) return 'Админ-панель не настроена';
    return 'Не удалось загрузить данные';
  }

  function safeErrorMeta(err) {
    return {
      name: err && err.name,
      status: err && err.status,
      message: err && err.message,
    };
  }

  return {
    onReady: onReady,
    initAdminPanel: initAdminPanel,
    normalizeResponse: normalizeResponse,
    formatGuests: formatGuests,
    formatDateTime: formatDateTime,
    formatCount: formatCount,
    countGuests: countGuests,
    countChildren: countChildren,
  };
});
