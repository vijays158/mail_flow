// Mounts every feature router under /api.
// Later phases add: /contacts, /templates, /campaigns, /email-logs, /analytics.
import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);

export default router;
