import mongoose from 'mongoose';

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 30;

const contactSchema = new mongoose.Schema(
  {
    // Owner of this contact. Every query filters by userId, so users only ever see their own contacts.
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name must be at most 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true, // normalized, so the unique index treats Priya@X.com and priya@x.com as the same
      maxlength: 254,
    },
    // Tags are stored lowercase ("Volunteers" and "volunteers" are one group).
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: MAX_TAG_LENGTH }],
      default: [],
      validate: { validator: (tags) => tags.length <= MAX_TAGS, message: `A contact can have at most ${MAX_TAGS} tags` },
    },
    isUnsubscribed: { type: Boolean, default: false },
    unsubscribedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One email per user: the same person can be a contact of two different users,
// but not twice for the same user. The database enforces this even under concurrent requests.
contactSchema.index({ userId: 1, email: 1 }, { unique: true });
// Fast "newest first" listing and tag filtering for one user.
contactSchema.index({ userId: 1, createdAt: -1 });
contactSchema.index({ userId: 1, tags: 1 });

contactSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    tags: this.tags,
    isUnsubscribed: this.isUnsubscribed,
    unsubscribedAt: this.unsubscribedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Contact = mongoose.model('Contact', contactSchema);
