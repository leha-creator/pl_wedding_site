'use strict';

const express = require('express');
const { createVisitsController } = require('../controllers/visits.controller');

function createVisitsRouter(options = {}) {
  const router = express.Router();
  const controller = createVisitsController(options.service);

  router.get('/summary', controller.getSummary);

  return router;
}

module.exports = { createVisitsRouter };
