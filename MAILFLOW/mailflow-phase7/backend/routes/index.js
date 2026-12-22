// Mounts every feature router under /api.
// Phase 8 adds /analytics.
import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import contactRoutes from './contact.routes.js';
import templateRoutes from './template.routes.js';
import campaignRoutes from './campaign.routes.js';
import emailLogRoutes from './emailLog.routes.js';
import publicRoutes from './public.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/contacts', contactRoutes);
router.use('/templates', templateRoutes);
router.use('/campaigns', campaignRoutes);
router.use('/email-logs', emailLogRoutes);
// No login: open tracking and unsubscribe links inside emails.
router.use('/public', publicRoutes);

export default router;
