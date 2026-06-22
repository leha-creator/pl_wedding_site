/**
 * Лёгкие взаимодействия лендинга:
 *  - scroll-reveal через IntersectionObserver (элементы [data-reveal]);
 *  - плавный скролл по якорным ссылкам;
 *  - опциональный параллакс обложки;
 *  - открытие/закрытие модалки анкеты (без логики формы — в следующей вехе).
 *
 * Уважает prefers-reduced-motion. Уровень логов настраивается:
 *   localStorage.setItem('LOG_LEVEL', 'debug')  // debug|info|warn|error
 */
(function () {
  'use strict';

  // --- Конфигурируемый клиентский логгер -----------------------------------
  var LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
  var levelName = 'info';
  try {
    levelName = (window.localStorage.getItem('LOG_LEVEL') || 'info').toLowerCase();
  } catch (e) {
    /* localStorage недоступен (приватный режим) — остаёмся на info */
  }
  var current = LEVELS[levelName] || LEVELS.info;
  function log(level, msg, data) {
    if (LEVELS[level] < current) return;
    var prefix = '[main] ' + level.toUpperCase() + ' ' + msg;
    if (data !== undefined) console.log(prefix, data);
    else console.log(prefix);
  }

  var reduceMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Переключаем no-js → js как можно раньше: контент управляется скриптом.
  document.documentElement.classList.remove('no-js');
  log('debug', 'инициализация', { reduceMotion: reduceMotion, logLevel: levelName });

  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  // --- 1. Scroll-reveal -----------------------------------------------------
  function initReveal() {
    var items = document.querySelectorAll('[data-reveal]');
    log('debug', 'scroll-reveal: найдено элементов', items.length);

    if (reduceMotion || !('IntersectionObserver' in window)) {
      // Без анимации — показываем сразу.
      items.forEach(function (el) {
        el.classList.add('is-visible');
      });
      log('debug', 'scroll-reveal: показ без анимации');
      return;
    }

    var observer = new IntersectionObserver(
      function (entries, obs) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.12 }
    );

    items.forEach(function (el) {
      observer.observe(el);
    });
  }

  // --- 2. Плавный скролл по якорям -----------------------------------------
  function initSmoothScroll() {
    var links = document.querySelectorAll('a[href^="#"]');
    links.forEach(function (link) {
      link.addEventListener('click', function (event) {
        var id = link.getAttribute('href');
        if (!id || id === '#') return;
        var target = document.querySelector(id);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({
          behavior: reduceMotion ? 'auto' : 'smooth',
          block: 'start',
        });
        log('debug', 'скролл к ' + id);
      });
    });
  }

  // --- 3. Параллакс обложки (опционально) ----------------------------------
  function initCoverParallax() {
    if (reduceMotion) return;
    var img = document.querySelector('.cover__img');
    var cover = document.getElementById('cover');
    if (!img || !cover) return;

    var ticking = false;
    function update() {
      var rect = cover.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        ticking = false;
        return;
      }
      var shift = Math.round(rect.top * -0.15);
      img.style.transform = 'translate3d(0,' + shift + 'px,0) scale(1.08)';
      ticking = false;
    }
    function onScroll() {
      if (!ticking) {
        window.requestAnimationFrame(update);
        ticking = true;
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    log('debug', 'параллакс обложки включён');
  }

  // --- 4. Модалка анкеты (только открытие/закрытие, без логики формы) -------
  function initRsvpModal() {
    var modal = document.getElementById('rsvp-modal');
    var openBtn = document.querySelector('[data-open-rsvp]');
    if (!modal || !openBtn) return;

    var supportsDialog = typeof modal.showModal === 'function';

    function openModal() {
      if (supportsDialog) {
        if (!modal.open) modal.showModal();
        return;
      }
      modal.setAttribute('open', '');
    }

    function closeModal() {
      if (typeof modal.close === 'function') {
        modal.close();
        return;
      }
      modal.removeAttribute('open');
    }

    openBtn.addEventListener('click', function () {
      openModal();
      log('debug', 'модалка анкеты открыта');
    });

    // Закрытие по клику на backdrop (вне .modal__inner)
    modal.addEventListener('click', function (event) {
      if (event.target === modal) {
        closeModal();
        log('debug', 'модалка закрыта по клику на фон');
      }
    });
  }

  onReady(function () {
    initReveal();
    initSmoothScroll();
    initCoverParallax();
    initRsvpModal();
    log('info', 'страница инициализирована');
  });
})();
