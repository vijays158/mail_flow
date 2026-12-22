import { Router } from 'express';
import { listEmailLogs, getEmailLog } from '../controllers/emailLog.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { idParamRules } from '../validators/common.validators.js';
import { listEmailLogRules } from '../validators/emailLog.validators.js';

const router = Router();

router.use(requireAuth);
router.get('/', listEmailLogRules, listEmailLogs);
router.get('/:id', idParamRules, getEmailLog);

export default router;
