import { Router } from 'express';
import { listEmailLogs, getEmailLog, emailLogSummary } from '../controllers/emailLog.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { idParamRules } from '../validators/common.validators.js';
import { listEmailLogRules, emailLogSummaryRules } from '../validators/emailLog.validators.js';

const router = Router();

router.use(requireAuth);
router.get('/', listEmailLogRules, listEmailLogs);
router.get('/summary', emailLogSummaryRules, emailLogSummary);
router.get('/:id', idParamRules, getEmailLog);

export default router;
