import mongoose from 'mongoose';

export const CAMPAIGN_STATUSES = ['draft', 'scheduled', 'sending', 'completed', 'failed', 'cancelled'];
export const AUDIENCE_TYPES = ['all', 'tags', 'contacts'];

const campaignSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    templateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Template', required: true },

    // Who receives it:
    //   all      -> every subscribed contact
    //   tags     -> subscribed contacts having at least one of `tags`
    //   contacts -> the subscribed contacts listed in `contactIds`
    audienceType: { type: String, enum: AUDIENCE_TYPES, default: 'all' },
    tags: { type: [String], default: [] },
    contactIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Contact' }], default: [] },

    status: { type: String, enum: CAMPAIGN_STATUSES, default: 'draft' },
    scheduledAt: { type: Date, default: null },

    // Copy of the template taken when sending starts. Editing or deleting the template
    // later never changes what this campaign sent.
    snapshot: {
      templateName: String,
      subject: String,
      body: String,
    },

    // Statistics, updated atomically ($inc) as each email is processed.
    totalRecipients: { type: Number, default: 0 },
    sentCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    openedCount: { type: Number, default: 0 },
    // Recipients who clicked the unsubscribe link in THIS campaign's email.
    unsubscribedCount: { type: Number, default: 0 },

    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

campaignSchema.index({ userId: 1, createdAt: -1 });
campaignSchema.index({ userId: 1, status: 1 });
// Used by the scheduler (Phase 7) and by restart recovery to find work.
campaignSchema.index({ status: 1, scheduledAt: 1 });

campaignSchema.methods.toPublicJSON = function toPublicJSON(template) {
  return {
    id: this._id.toString(),
    name: this.name,
    templateId: this.templateId?.toString() ?? null,
    templateName: template?.name ?? this.snapshot?.templateName ?? null,
    audienceType: this.audienceType,
    tags: this.tags,
    contactIds: this.contactIds.map(String),
    status: this.status,
    scheduledAt: this.scheduledAt,
    totalRecipients: this.totalRecipients,
    sentCount: this.sentCount,
    failedCount: this.failedCount,
    openedCount: this.openedCount,
    unsubscribedCount: this.unsubscribedCount,
    startedAt: this.startedAt,
    completedAt: this.completedAt,
    lastError: this.lastError,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Campaign = mongoose.model('Campaign', campaignSchema);
