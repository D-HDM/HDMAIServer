const router = require('express').Router();
const ctrl = require('../../controllers/client/visionController');
const projectAuth = require('../../middleware/projectAuth');

router.post('/', projectAuth('completion'), ctrl.vision);

module.exports = router;