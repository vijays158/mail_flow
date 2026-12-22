import { Router } from 'express';
import {
  listCampaigns,
  getCampaign,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  previewAudience,
  sendCampaign,
  scheduleCampaign,
  cancelCampaign,
} from '../controllers/campaign.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { idParamRules } from '../validators/common.validators.js';
import { campaignRules, audiencePreviewRules, listCampaignRules, scheduleRules } from '../validators/campaign.validators.js';

const router = Router();

router.use(requireAuth);

router.get('/', listCampaignRules, listCampaigns);
router.post('/', campaignRules, createCampaign);
router.post('/audience/preview', audiencePreviewRules, previewAudience);
router.get('/:id', idParamRules, getCampaign);
router.put('/:id', idParamRules, campaignRules, updateCampaign);
router.delete('/:id', idParamRules, deleteCampaign);
router.post('/:id/send', idParamRules, sendCampaign);
router.post('/:id/schedule', idParamRules, scheduleRules, scheduleCampaign);
router.post('/:id/cancel', idParamRules, cancelCampaign);

export default router;
