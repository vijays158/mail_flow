import { body, query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { paginationRules } from './common.validators.js';
import { AUDIENCE_TYPES, CAMPAIGN_STATUSES } from '../models/Campaign.js';
import { normalizeTags } from '../utils/tags.js';

const MAX_SELECTED_CONTACTS = 5000;

const audienceRules = [
  body('audienceType').isIn(AUDIENCE_TYPES).withMessage('Choose who receives this campaign'),
  body('tags')
    .optional()
    .custom((v) => {
      normalizeTags(v);
      return true;
    })
    .customSanitizer((v) => {
      try {
        return normalizeTags(v);
      } catch {
        return v;
      }
    }),
  body('tags').if(body('audienceType').equals('tags')).custom((v) => Array.isArray(v) && v.length > 0).withMessage('Select at least one tag'),
  body('contactIds').optional().isArray({ max: MAX_SELECTED_CONTACTS }).withMessage(`Select at most ${MAX_SELECTED_CONTACTS} contacts`),
  body('contactIds.*').isMongoId().withMessage('Invalid contact id'),
  body('contactIds')
    .if(body('audienceType').equals('contacts'))
    .custom((v) => Array.isArray(v) && v.length > 0)
    .withMessage('Select at least one contact'),
];

export const campaignRules = [
  body('name')
    .isString().withMessage('Campaign name is required')
    .trim()
    .notEmpty().withMessage('Campaign name is required')
    .isLength({ max: 120 }).withMessage('Name must be at most 120 characters'),
  body('templateId').isMongoId().withMessage('Choose a template'),
  ...audienceRules,
  validate,
];

export const audiencePreviewRules = [...audienceRules, validate];

export const listCampaignRules = [
  ...paginationRules,
  query('status').optional().isIn(CAMPAIGN_STATUSES).withMessage('Unknown status'),
  query('search').optional().isString().trim().isLength({ max: 100 }),
  validate,
];

// The time must be at least a minute ahead (so it isn't "in the past" by the time it's saved)
// and at most a year ahead. Times are ISO 8601; the browser sends UTC ("...Z").
export const MIN_SCHEDULE_AHEAD_MS = 60 * 1000;
export const MAX_SCHEDULE_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;
export const scheduleRules = [
  body('scheduledAt')
    .isISO8601({ strict: true }).withMessage('Choose a valid date and time')
    .bail()
    .custom((value) => {
      const at = new Date(value).getTime();
      if (at < Date.now() + MIN_SCHEDULE_AHEAD_MS) throw new Error('Choose a time at least 1 minute in the future');
      if (at > Date.now() + MAX_SCHEDULE_AHEAD_MS) throw new Error('Choose a time within the next year');
      return true;
    }),
  validate,
];
