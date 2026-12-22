// Routes opened from inside emails by recipients (who have no MailFlow account).
import { Router } from 'express';
import { trackOpen, unsubscribeInfo, unsubscribe } from '../controllers/public.controller.js';
import { publicLinkLimiter } from '../middleware/rateLimiters.js';

const router = Router();

router.get('/open/:token', trackOpen);
router.get('/unsubscribe/:token', publicLinkLimiter, unsubscribeInfo);
router.post('/unsubscribe/:token', publicLinkLimiter, unsubscribe);

export default router;
