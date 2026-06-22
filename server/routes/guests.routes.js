'use strict';

const express = require('express');
const { createGuestsController } = require('../controllers/guests.controller');

function createGuestsRouter(options = {}) {
  const router = express.Router();
  const controller = createGuestsController(options.service);

  router.post('/', controller.create);
  router.get('/:token', controller.getByToken);
  router.put('/:token', controller.updateByToken);

  return router;
}

module.exports = { createGuestsRouter };
