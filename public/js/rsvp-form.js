(function (root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
    return;
  }

  root.RsvpForm = factory();
  if (root.document) {
    root.RsvpForm.onReady(function () {
      root.RsvpForm.initRsvpForm(root.document, root);
    });
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
  var LIMITS = {
    contactPhone: 32,
    guestFullName: 120,
  };
  var TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function onReady(fn) {
    if (typeof document === 'undefined') return;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
      return;
    }
    fn();
  }

  function createLogger(env) {
    var levelName = 'info';
    try {
      levelName = ((env.localStorage && env.localStorage.getItem('LOG_LEVEL')) || 'info').toLowerCase();
    } catch (e) {
      levelName = 'info';
    }
    var current = LEVELS[levelName] || LEVELS.info;

    return function log(level, message, meta) {
      if (LEVELS[level] < current || !env.console) return;
      var prefix = '[RsvpForm.' + level.toUpperCase() + '] ' + message;
      if (meta !== undefined) env.console.log(prefix, meta);
      else env.console.log(prefix);
    };
  }

  function initRsvpForm(doc, env) {
    env = env || (typeof window !== 'undefined' ? window : {});

    var modal = doc.getElementById('rsvp-modal');
    var form = doc.querySelector('[data-rsvp-form]');
    var guestList = doc.querySelector('[data-guest-list]');
    var addGuestBtn = doc.querySelector('[data-add-guest]');
    var submitBtn = doc.querySelector('[data-submit-rsvp]');
    var closeBtn = doc.querySelector('[data-close-rsvp]');
    var statusEl = doc.querySelector('[data-rsvp-status]');
    var log = createLogger(env);
    var state = { token: '', mode: 'create', loading: false };

    if (!modal || !form || !guestList || !addGuestBtn || !submitBtn) {
      log('warn', 'инициализация пропущена: не найдены элементы формы', {
        hasModal: Boolean(modal),
        hasForm: Boolean(form),
        hasGuestList: Boolean(guestList),
      });
      return;
    }

    try {
      bindEvents();
      updateGuestRows(guestList);
      setStatus(statusEl, '', '');
      log('debug', 'инициализация RSVP-модуля завершена', {
        guestCount: getGuestRows(guestList).length,
      });

      var tokenState = resolveDeviceToken(env);
      log('debug', 'источник token выбран', { source: tokenState.source, hasToken: Boolean(tokenState.token) });
      if (tokenState.token) {
        loadExistingRsvp(tokenState.token, {
          source: tokenState.source,
          openOnLoad: tokenState.source === 'url',
        });
      }
    } catch (err) {
      log('error', 'ошибка инициализации RSVP-модуля', safeErrorMeta(err));
    }

    function bindEvents() {
      addGuestBtn.addEventListener('click', function () {
        guestList.appendChild(createGuestRow(doc, getGuestRows(guestList).length + 1, {}));
        updateGuestRows(guestList);
        log('debug', 'строка гостя добавлена', { guestCount: getGuestRows(guestList).length });
      });

      guestList.addEventListener('click', function (event) {
        var removeBtn = event.target.closest('[data-remove-guest]');
        if (!removeBtn) return;
        var rows = getGuestRows(guestList);
        if (rows.length <= 1) return;
        removeBtn.closest('[data-guest-row]').remove();
        updateGuestRows(guestList);
        log('debug', 'строка гостя удалена', { guestCount: getGuestRows(guestList).length });
      });

      form.addEventListener('submit', function (event) {
        event.preventDefault();
        submitRsvp();
      });

      if (closeBtn) {
        closeBtn.addEventListener('click', function () {
          closeModal(modal);
        });
      }

    }

    async function submitRsvp() {
      var startedAt = Date.now();
      var payload = buildRsvpPayload(form);
      var validation = validateClientPayload(payload);
      clearErrors(form, guestList, statusEl);
      log('debug', 'результат клиентской валидации', {
        guestCount: payload.guests.length,
        errorCount: validation.errors.length,
        hasContactPhone: Boolean(payload.contactPhone),
      });

      if (!validation.valid) {
        renderValidationErrors(form, guestList, validation.errors);
        setStatus(statusEl, 'Проверьте поля анкеты.', 'error');
        log('warn', 'клиентская валидация не прошла', {
          errorCount: validation.errors.length,
          fields: validation.errors.map(function (error) { return error.field; }),
        });
        return;
      }

      setLoading(true);
      try {
        var method = state.token ? 'PUT' : 'POST';
        var endpoint = state.token ? '/api/guests/' + encodeURIComponent(state.token) : '/api/guests';
        log('debug', 'API-вызов начат', {
          type: state.token ? 'update' : 'create',
          guestCount: payload.guests.length,
          hasToken: Boolean(state.token),
        });

        var rsvp = await requestJson(env, endpoint, {
          method: method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });

        state.token = rsvp.token;
        state.mode = 'editing';
        saveToken(env, rsvp.token);
        setStatus(statusEl, 'Анкета сохранена.', 'success');
        log('info', 'анкета успешно сохранена', {
          type: method === 'POST' ? 'create' : 'update',
          token: rsvp.token,
          guestCount: Array.isArray(rsvp.guests) ? rsvp.guests.length : payload.guests.length,
          durationMs: Date.now() - startedAt,
        });
      } catch (err) {
        if (err.status === 404 && state.token) {
          clearSavedToken(env);
          state.token = '';
          state.mode = 'create';
        }
        var message = err.status === 404
          ? 'Сохранённая анкета не найдена. Отправьте данные ещё раз.'
          : err.message || 'Не удалось сохранить анкету. Попробуйте ещё раз.';
        setStatus(statusEl, message, 'error');
        log(err.status && err.status < 500 ? 'warn' : 'error', 'API-вызов завершился ошибкой', {
          status: err.status,
          name: err.name,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        setLoading(false);
      }
    }

    async function loadExistingRsvp(token, options) {
      options = options || {};
      var startedAt = Date.now();
      state.token = token;
      state.mode = 'editing';
      setLoading(true);
      setStatus(statusEl, 'Загружаем сохранённую анкету...', '');
      if (options.openOnLoad) openModal(modal);
      log('debug', 'загрузка сохранённой анкеты начата', {
        hasToken: true,
        source: options.source || 'unknown',
      });

      try {
        var rsvp = await requestJson(env, '/api/guests/' + encodeURIComponent(token), { method: 'GET' });
        saveToken(env, token);
        fillForm(form, guestList, rsvp, doc);
        setStatus(statusEl, 'Анкета загружена. Можно обновить данные.', 'success');
        log('info', 'сохранённая анкета загружена', {
          token: token,
          guestCount: Array.isArray(rsvp.guests) ? rsvp.guests.length : 0,
          durationMs: Date.now() - startedAt,
        });
      } catch (err) {
        if (err.status === 400 || err.status === 404) {
          clearSavedToken(env);
          state.token = '';
          state.mode = 'create';
          setStatus(statusEl, '', '');
          log('warn', 'сохранённый token очищен после ошибки загрузки анкеты', {
            status: err.status,
            source: options.source || 'unknown',
            durationMs: Date.now() - startedAt,
          });
        } else {
          setStatus(statusEl, 'Не удалось загрузить сохранённую анкету.', 'error');
        }
        log(err.status && err.status < 500 ? 'warn' : 'error', 'загрузка анкеты завершилась ошибкой', {
          status: err.status,
          name: err.name,
          durationMs: Date.now() - startedAt,
        });
      } finally {
        setLoading(false);
      }
    }

    function setLoading(value) {
      state.loading = value;
      modal.classList.toggle('is-loading', value);
      submitBtn.disabled = value;
      addGuestBtn.disabled = value;
      submitBtn.textContent = value ? 'Сохраняем...' : 'Отправить';
      log('debug', 'состояние формы изменено', {
        state: value ? 'loading' : state.mode,
        guestCount: getGuestRows(guestList).length,
      });
    }
  }

  function collectFormState(form) {
    var guests = Array.prototype.map.call(form.querySelectorAll('[data-guest-row]'), function (row) {
      return {
        fullName: getValue(row.querySelector('[data-guest-name]')),
        isChild: Boolean(row.querySelector('[data-guest-child]') && row.querySelector('[data-guest-child]').checked),
      };
    });

    return {
      contactPhone: getValue(form.elements.contactPhone),
      guests: guests,
    };
  }

  function normalizeFormState(source) {
    var raw = source && source.elements ? collectFormState(source) : source || {};
    return {
      contactPhone: normalizeText(raw.contactPhone),
      guests: Array.isArray(raw.guests) ? raw.guests.map(function (guest) {
        return {
          fullName: normalizeText(guest && guest.fullName),
          isChild: Boolean(guest && guest.isChild),
        };
      }) : [],
    };
  }

  function buildRsvpPayload(source) {
    var state = normalizeFormState(source);
    return {
      contactPhone: state.contactPhone || null,
      guests: state.guests.map(function (guest) {
        return {
          fullName: guest.fullName,
          isChild: guest.isChild === true,
        };
      }),
    };
  }

  function validateClientPayload(payload) {
    var errors = [];
    validateOptionalText(errors, payload.contactPhone, LIMITS.contactPhone, 'contactPhone', 'Телефон');

    if (!Array.isArray(payload.guests) || payload.guests.length === 0) {
      errors.push({ field: 'guests', message: 'Укажите хотя бы одного гостя.' });
    } else {
      payload.guests.forEach(function (guest, index) {
        var field = 'guests.' + index + '.fullName';
        if (!guest.fullName) {
          errors.push({ field: field, message: 'Укажите фамилию и имя гостя.' });
        } else if (guest.fullName.length > LIMITS.guestFullName) {
          errors.push({ field: field, message: 'Имя гостя не должно быть длиннее 120 символов.' });
        }
      });
    }

    return { valid: errors.length === 0, errors: errors };
  }

  function validateOptionalText(errors, value, maxLength, field, label) {
    if (value && value.length > maxLength) {
      errors.push({ field: field, message: label + ': максимум ' + maxLength + ' символов.' });
    }
  }

  function getTokenFromUrl(urlValue) {
    if (!urlValue) return '';
    try {
      var url = new URL(urlValue, 'http://localhost');
      var token = (url.searchParams.get('rsvp') || url.searchParams.get('token') || '').trim();
      return TOKEN_PATTERN.test(token) ? token : '';
    } catch (err) {
      return '';
    }
  }

  function resolveDeviceToken(env) {
    var urlToken = getTokenFromUrl(env.location ? env.location.href : '');
    if (urlToken) {
      return { token: urlToken, source: 'url' };
    }

    var savedToken = getSavedToken(env);
    if (savedToken) {
      return { token: savedToken, source: 'localStorage' };
    }

    return { token: '', source: 'none' };
  }

  function getSavedToken(env) {
    try {
      var token = env.localStorage ? String(env.localStorage.getItem('RSVP_TOKEN') || '').trim() : '';
      return TOKEN_PATTERN.test(token) ? token : '';
    } catch (err) {
      return '';
    }
  }

  function summarizePayload(payload) {
    return {
      guestCount: payload && Array.isArray(payload.guests) ? payload.guests.length : 0,
      hasContactPhone: Boolean(payload && payload.contactPhone),
    };
  }

  function createGuestRow(doc, index, guest) {
    var row = doc.createElement('fieldset');
    row.className = 'guest-row';
    row.setAttribute('data-guest-row', '');
    row.innerHTML =
      '<legend class="visually-hidden">Гость ' + index + '</legend>' +
      '<label class="field">' +
      '<span class="field__label">Фамилия и имя</span>' +
      '<input class="field__input" type="text" name="guestFullName" autocomplete="name" maxlength="120" data-guest-name />' +
      '</label>' +
      '<label class="guest-row__child">' +
      '<input type="checkbox" name="guestIsChild" data-guest-child />' +
      '<span>Ребёнок</span>' +
      '</label>' +
      '<button class="guest-row__remove" type="button" data-remove-guest>Удалить</button>' +
      '<span class="field__error" data-guest-error></span>';
    row.querySelector('[data-guest-name]').value = guest.fullName || '';
    row.querySelector('[data-guest-child]').checked = guest.isChild === true;
    return row;
  }

  function fillForm(form, guestList, rsvp, doc) {
    if (form.elements.contactPhone) {
      form.elements.contactPhone.value = rsvp.contactPhone || '';
    }
    guestList.innerHTML = '';
    (Array.isArray(rsvp.guests) && rsvp.guests.length ? rsvp.guests : [{ fullName: '', isChild: false }])
      .forEach(function (guest, index) {
        guestList.appendChild(createGuestRow(doc, index + 1, guest));
      });
    updateGuestRows(guestList);
  }

  function updateGuestRows(guestList) {
    var rows = getGuestRows(guestList);
    rows.forEach(function (row, index) {
      var legend = row.querySelector('legend');
      var removeBtn = row.querySelector('[data-remove-guest]');
      if (legend) legend.textContent = 'Гость ' + (index + 1);
      if (removeBtn) removeBtn.hidden = rows.length <= 1;
    });
  }

  function renderValidationErrors(form, guestList, errors) {
    errors.forEach(function (error) {
      if (error.field.indexOf('guests.') === 0) {
        var index = Number(error.field.split('.')[1]);
        var row = getGuestRows(guestList)[index];
        if (!row) return;
        row.classList.add('is-error');
        var message = row.querySelector('[data-guest-error]');
        var input = row.querySelector('[data-guest-name]');
        if (message) message.textContent = error.message;
        if (input) input.setAttribute('aria-invalid', 'true');
        return;
      }

      var field = form.querySelector('[data-error-for="' + error.field + '"]');
      var errorEl = form.querySelector('[data-field-error="' + error.field + '"]');
      if (field) {
        field.closest('.field').classList.add('is-error');
        field.setAttribute('aria-invalid', 'true');
        if (errorEl && errorEl.id) field.setAttribute('aria-describedby', errorEl.id);
      }
      if (errorEl) errorEl.textContent = error.message;
    });
  }

  function clearErrors(form, guestList, statusEl) {
    Array.prototype.forEach.call(form.querySelectorAll('.is-error'), function (el) {
      el.classList.remove('is-error');
    });
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (el) {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
    });
    Array.prototype.forEach.call(form.querySelectorAll('[data-field-error], [data-guest-error]'), function (el) {
      el.textContent = '';
    });
    setStatus(statusEl, '', '');
  }

  async function requestJson(env, url, options) {
    var response = await env.fetch(url, options);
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

  function setStatus(statusEl, message, type) {
    if (!statusEl) return;
    statusEl.textContent = message || '';
    statusEl.classList.toggle('is-error', type === 'error');
    statusEl.classList.toggle('is-success', type === 'success');
  }

  function openModal(modal) {
    if (typeof modal.showModal === 'function' && !modal.open) {
      modal.showModal();
      return;
    }
    modal.setAttribute('open', '');
  }

  function closeModal(modal) {
    if (typeof modal.close === 'function') {
      modal.close();
      return;
    }
    modal.removeAttribute('open');
  }

  function saveToken(env, token) {
    try {
      if (env.localStorage && TOKEN_PATTERN.test(token)) env.localStorage.setItem('RSVP_TOKEN', token);
    } catch (err) {
      /* localStorage может быть недоступен; анкета всё равно сохраняется на сервере. */
    }
  }

  function clearSavedToken(env) {
    try {
      if (env.localStorage) env.localStorage.removeItem('RSVP_TOKEN');
    } catch (err) {
      /* localStorage может быть недоступен; очищать нечего. */
    }
  }

  function getGuestRows(guestList) {
    return Array.prototype.slice.call(guestList.querySelectorAll('[data-guest-row]'));
  }

  function getValue(input) {
    return input && typeof input.value === 'string' ? input.value.trim() : '';
  }

  function normalizeText(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function safeErrorMeta(err) {
    return {
      name: err && err.name,
      message: err && err.message,
    };
  }

  return {
    LIMITS: LIMITS,
    TOKEN_PATTERN: TOKEN_PATTERN,
    onReady: onReady,
    initRsvpForm: initRsvpForm,
    normalizeFormState: normalizeFormState,
    buildRsvpPayload: buildRsvpPayload,
    validateClientPayload: validateClientPayload,
    getTokenFromUrl: getTokenFromUrl,
    resolveDeviceToken: resolveDeviceToken,
    getSavedToken: getSavedToken,
    summarizePayload: summarizePayload,
  };
});
