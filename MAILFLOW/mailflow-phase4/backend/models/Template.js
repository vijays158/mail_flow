import mongoose from 'mongoose';
import { listPlaceholders } from '../services/templateRenderer.js';

export const TEMPLATE_LIMITS = { name: 100, subject: 200, body: 20000 };

const templateSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: TEMPLATE_LIMITS.name },
    subject: { type: String, required: true, trim: true, maxlength: TEMPLATE_LIMITS.subject },
    body: { type: String, required: true, maxlength: TEMPLATE_LIMITS.body },
  },
  { timestamps: true }
);

// Template names are unique per user, ignoring letter case ("Welcome" = "welcome"),
// so users can tell templates apart when choosing one for a campaign.
// collation strength 2 = compare case-insensitively.
templateSchema.index({ userId: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
templateSchema.index({ userId: 1, updatedAt: -1 });

templateSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    subject: this.subject,
    body: this.body,
    placeholders: listPlaceholders(`${this.subject}\n${this.body}`),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Template = mongoose.model('Template', templateSchema);
