import { body } from 'express-validator';
import { validate } from '../middleware/validate.js';

// Password rules: 8-72 characters, at least one letter and one number.
// 72 is bcrypt's maximum input length; longer passwords would be silently truncated.
const passwordRule = body('password')
  .isString().withMessage('Password is required')
  .isLength({ min: 8, max: 72 }).withMessage('Password must be 8 to 72 characters')
  .matches(/[A-Za-z]/).withMessage('Password must contain at least one letter')
  .matches(/\d/).withMessage('Password must contain at least one number');

const emailRule = body('email')
  .isString().withMessage('Email is required')
  .trim()
  .notEmpty().withMessage('Email is required')
  .isEmail().withMessage('Enter a valid email address')
  .isLength({ max: 254 }).withMessage('Email is too long')
  .toLowerCase();

export const registerRules = [
  body('name')
    .isString().withMessage('Name is required')
    .trim()
    .notEmpty().withMessage('Name is required')
    .isLength({ max: 80 }).withMessage('Name must be at most 80 characters'),
  emailRule,
  passwordRule,
  validate,
];

export const loginRules = [
  emailRule,
  body('password').isString().notEmpty().withMessage('Password is required'),
  validate,
];
