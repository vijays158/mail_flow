import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// Cost factor for bcrypt: 2^12 hashing rounds. Slow enough to make brute-forcing
// stolen hashes expensive, fast enough (~250 ms) for a login request.
const SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [80, 'Name must be at most 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true, // "Ajay@Mail.com" and "ajay@mail.com" are the same account
      unique: true, // creates a unique index: the database itself rejects duplicates
      maxlength: 254,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // never returned by queries unless explicitly requested with .select('+password')
    },
  },
  { timestamps: true } // adds createdAt and updatedAt
);

// Hash the password whenever it is set or changed, before saving.
// Plain-text passwords are never stored.
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

// Compare a login attempt with the stored hash.
userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

// Shape of a user in API responses: no password, no __v, `id` instead of `_id`.
userSchema.methods.toPublicJSON = function toPublicJSON() {
  return { id: this._id.toString(), name: this.name, email: this.email, createdAt: this.createdAt };
};

export const User = mongoose.model('User', userSchema);
