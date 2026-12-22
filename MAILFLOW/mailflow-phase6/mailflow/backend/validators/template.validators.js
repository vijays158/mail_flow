import { body, query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { TEMPLATE_LIMITS } from '../models/Template.js';
import { findPlaceholderErrors } from '../services/templateRenderer.js';

// Fails with the first placeholder problem, e.g. "Unsupported placeholder: {{phone}}. Use {{name}}, ..."
const placeholdersValid = (value) => {
  const [error] = findPlaceholderErrors(value);
  if (error) throw new Error(error);
  return true;
};

const subjectRule = body('subject')
  .isString().withMessage('Subject is required')
  .trim()
  .notEmpty().withMessage('Subject is required')
  .isLength({ max: TEMPLATE_LIMITS.subject }).withMessage(`Subject must be at most ${TEMPLATE_LIMITS.subject} characters`)
  .bail()
  .custom(placeholdersValid);

const bodyRule = body('body')
  .isString().withMessage('Email body is required')
  .custom((v) => v.trim().length > 0).withMessage('Email body is required')
  .isLength({ max: TEMPLATE_LIMITS.body }).withMessage(`Email body must be at most ${TEMPLATE_LIMITS.body.toLocaleString()} characters`)
  .bail()
  .custom(placeholdersValid);

export const templateRules = [
  body('name')
    .isString().withMessage('Template name is required')
    .trim()
    .notEmpty().withMessage('Template name is required')
    .isLength({ max: TEMPLATE_LIMITS.name }).withMessage(`Name must be at most ${TEMPLATE_LIMITS.name} characters`),
  subjectRule,
  bodyRule,
  validate,
];

// Preview accepts unfinished templates, so empty subject/body are allowed;
// placeholder problems are returned in the response instead of as a 400.
export const previewRules = [
  body('subject').optional().isString().isLength({ max: TEMPLATE_LIMITS.subject }),
  body('body').optional().isString().isLength({ max: TEMPLATE_LIMITS.body }),
  body('contactId').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid contact id'),
  validate,
];

export const listTemplateRules = [
  query('search').optional().isString().trim().isLength({ max: 100 }),
  validate,
];
