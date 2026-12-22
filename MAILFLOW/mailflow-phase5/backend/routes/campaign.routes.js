import { Router } from 'express';
import {
  listCampaigns,
  getCampaign,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  previewAudience,
  sendCampaign,
} from '../controllers/campaign.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { idParamRules } from '../validators/common.validators.js';
import { campaignRules, audiencePreviewRules, listCampaignRules } from '../validators/campaign.validators.js';

const router = Router();

router.use(requireAuth);

router.get('/', listCampaignRules, listCampaigns);
router.post('/', campaignRules, createCampaign);
router.post('/audience/preview', audiencePreviewRules, previewAudience);
router.get('/:id', idParamRules, getCampaign);
router.put('/:id', idParamRules, campaignRules, updateCampaign);
router.delete('/:id', idParamRules, deleteCampaign);
router.post('/:id/send', idParamRules, sendCampaign);

export default router;
