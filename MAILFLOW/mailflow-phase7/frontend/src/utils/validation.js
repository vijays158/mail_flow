// Form rules shared by the login and register pages (React Hook Form format).
// They mirror the backend rules in backend/validators/auth.validators.js, so users
// see errors instantly; the backend still validates everything on its own.

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailRules = {
  required: 'Email is required',
  pattern: { value: EMAIL_PATTERN, message: 'Enter a valid email address' },
  maxLength: { value: 254, message: 'Email is too long' },
};

export const nameRules = {
  required: 'Name is required',
  validate: (v) => v.trim().length > 0 || 'Name is required',
  maxLength: { value: 80, message: 'Name must be at most 80 characters' },
};

export const newPasswordRules = {
  required: 'Password is required',
  minLength: { value: 8, message: 'Password must be 8 to 72 characters' },
  maxLength: { value: 72, message: 'Password must be 8 to 72 characters' },
  validate: {
    letter: (v) => /[A-Za-z]/.test(v) || 'Password must contain at least one letter',
    number: (v) => /\d/.test(v) || 'Password must contain at least one number',
  },
};

// Copies the backend's field errors ({ field, message }[]) onto the form inputs.
export function applyServerErrors(err, setError) {
  if (!Array.isArray(err.errors)) return false;
  err.errors.forEach(({ field, message }) => setError(field, { type: 'server', message }));
  return err.errors.length > 0;
}
