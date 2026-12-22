import { query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { paginationRules } from './common.validators.js';
import { EMAIL_LOG_STATUSES } from '../models/EmailLog.js';

export const listEmailLogRules = [
  ...paginationRules,
  query('campaignId').optional().isMongoId().withMessage('Invalid campaign id'),
  query('status').optional().isIn(EMAIL_LOG_STATUSES).withMessage('Unknown status'),
  query('search').optional().isString().trim().isLength({ max: 100 }),
  validate,
];

export const emailLogSummaryRules = [
  query('campaignId').optional().isMongoId().withMessage('Invalid campaign id'),
  query('search').optional().isString().trim().isLength({ max: 100 }),
  validate,
];
