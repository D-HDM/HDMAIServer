const router = require('express').Router();
const ctrl = require('../../controllers/client/embeddingController');
const projectAuth = require('../../middleware/projectAuth');

router.post('/', projectAuth('completion'), ctrl.embed);

module.exports = router;