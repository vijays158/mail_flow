import { body, query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { paginationRules } from './common.validators.js';
import { normalizeTags } from '../utils/tags.js';

const nameRule = body('name')
  .isString().withMessage('Name is required')
  .trim()
  .notEmpty().withMessage('Name is required')
  .isLength({ max: 100 }).withMessage('Name must be at most 100 characters');

const emailRule = body('email')
  .isString().withMessage('Email is required')
  .trim()
  .notEmpty().withMessage('Email is required')
  .isEmail().withMessage('Enter a valid email address')
  .isLength({ max: 254 }).withMessage('Email is too long')
  .toLowerCase();

// The custom validator reports normalizeTags' error message (too many / too long tags).
// The sanitizer then replaces the input with the clean array. Sanitizers run even when
// validation failed, so it returns the raw value in that case (the request is rejected anyway).
const tagsRule = body('tags')
  .optional()
  .custom((value) => {
    normalizeTags(value);
    return true;
  })
  .customSanitizer((value) => {
    try {
      return normalizeTags(value);
    } catch {
      return value;
    }
  });

export const createContactRules = [nameRule, emailRule, tagsRule, validate];

export const updateContactRules = [
  nameRule,
  emailRule,
  tagsRule,
  body('isUnsubscribed').optional().isBoolean({ strict: true }).withMessage('isUnsubscribed must be true or false'),
  validate,
];

export const listContactRules = [
  ...paginationRules,
  query('search').optional().isString().trim().isLength({ max: 100 }).withMessage('Search is too long'),
  query('tag').optional().isString().trim().toLowerCase().isLength({ max: 30 }),
  query('status')
    .optional()
    .isIn(['all', 'subscribed', 'unsubscribed'])
    .withMessage('status must be all, subscribed or unsubscribed'),
  validate,
];
