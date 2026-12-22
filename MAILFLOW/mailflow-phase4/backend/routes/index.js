// Mounts every feature router under /api.
// Later phases add: /campaigns, /email-logs, /analytics.
import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import contactRoutes from './contact.routes.js';
import templateRoutes from './template.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/contacts', contactRoutes);
router.use('/templates', templateRoutes);

export default router;
