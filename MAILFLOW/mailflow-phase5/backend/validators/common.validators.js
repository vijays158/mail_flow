import { param, query } from 'express-validator';
import { validate } from '../middleware/validate.js';

// :id must be a valid MongoDB ObjectId, otherwise 400 (instead of a confusing 500 or 404).
export const idParamRules = [param('id').isMongoId().withMessage('Invalid id'), validate];

export const paginationRules = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer').toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100').toInt(),
];
