import { Router } from 'express';
import {
  listTemplates,
  listPlaceholders,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  previewTemplate,
} from '../controllers/template.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { idParamRules } from '../validators/common.validators.js';
import { templateRules, previewRules, listTemplateRules } from '../validators/template.validators.js';

const router = Router();

router.use(requireAuth);

router.get('/', listTemplateRules, listTemplates);
router.post('/', templateRules, createTemplate);
router.get('/placeholders', listPlaceholders);
router.post('/preview', previewRules, previewTemplate);
router.get('/:id', idParamRules, getTemplate);
router.put('/:id', idParamRules, templateRules, updateTemplate);
router.delete('/:id', idParamRules, deleteTemplate);

export default router;
