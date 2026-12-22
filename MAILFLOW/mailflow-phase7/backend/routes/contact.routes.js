import { Router } from 'express';
import {
  listContacts,
  listTags,
  getContact,
  createContact,
  updateContact,
  deleteContact,
  unsubscribeContact,
  resubscribeContact,
  importContacts,
} from '../controllers/contact.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { csvUpload } from '../middleware/upload.js';
import { idParamRules } from '../validators/common.validators.js';
import { createContactRules, updateContactRules, listContactRules } from '../validators/contact.validators.js';

const router = Router();

// Every contact route requires a logged-in user.
router.use(requireAuth);

router.get('/', listContactRules, listContacts);
router.post('/', createContactRules, createContact);
router.get('/tags', listTags); // must be before /:id, otherwise "tags" would be read as an id
router.post('/import', csvUpload, importContacts);
router.get('/:id', idParamRules, getContact);
router.put('/:id', idParamRules, updateContactRules, updateContact);
router.delete('/:id', idParamRules, deleteContact);
router.patch('/:id/unsubscribe', idParamRules, unsubscribeContact);
router.patch('/:id/resubscribe', idParamRules, resubscribeContact);

export default router;
