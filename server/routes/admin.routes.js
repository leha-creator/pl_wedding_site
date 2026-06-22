'use strict';

const express = require('express');
const { createAdminController } = require('../controllers/admin.controller');

function createAdminRouter(options = {}) {
  const router = express.Router();
  const controller = createAdminController(options.service);

  router.get('/responses', controller.listResponses);
  router.get('/summary', controller.getSummary);

  return router;
}

module.exports = { createAdminRouter };
