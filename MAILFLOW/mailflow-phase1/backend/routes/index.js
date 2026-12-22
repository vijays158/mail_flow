// Mounts every feature router under /api.
// Later phases add: /auth, /contacts, /templates, /campaigns, /email-logs, /analytics.
import { Router } from 'express';
import healthRoutes from './health.routes.js';

const router = Router();

router.use('/health', healthRoutes);

export default router;
