import mongoose from 'mongoose';

// pending -> waiting to be sent (created when the campaign starts sending)
// sent    -> the SMTP server ACCEPTED the message. This is not proof it reached the inbox.
// failed  -> could not be sent after the allowed retries; see errorMessage
// opened  -> the recipient's email client loaded the tracking image. Only possible after "sent".
//            Not 100% reliable: many clients block images (opens are missed) and some
//            privacy features load images automatically (opens are over-counted).
export const EMAIL_LOG_STATUSES = ['pending', 'sent', 'failed', 'opened'];

const emailLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
    contactId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contact', required: true },
    // Copied from the contact, so the log stays readable even if the contact is edited or deleted.
    recipientEmail: { type: String, required: true },
    recipientName: { type: String, default: '' },

    status: { type: String, enum: EMAIL_LOG_STATUSES, default: 'pending' },
    attempts: { type: Number, default: 0 },
    errorMessage: { type: String, default: null },
    messageId: { type: String, default: null },
    // Ethereal web link to view the test email. Only returned to the owner, never public.
    previewUrl: { type: String, default: null },
    sentAt: { type: Date, default: null },
    openedAt: { type: Date, default: null },
    // Set when the recipient used this email's unsubscribe link.
    unsubscribedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One log per recipient per campaign. Even if sending were triggered twice,
// the database refuses a second log for the same contact, so nobody gets the email twice.
emailLogSchema.index({ campaignId: 1, contactId: 1 }, { unique: true });
emailLogSchema.index({ campaignId: 1, status: 1 });
emailLogSchema.index({ userId: 1, createdAt: -1 });

emailLogSchema.methods.toPublicJSON = function toPublicJSON(campaignName) {
  return {
    id: this._id.toString(),
    campaignId: this.campaignId.toString(),
    campaignName: campaignName ?? null,
    contactId: this.contactId.toString(),
    recipientEmail: this.recipientEmail,
    recipientName: this.recipientName,
    status: this.status,
    attempts: this.attempts,
    errorMessage: this.errorMessage,
    previewUrl: this.previewUrl,
    sentAt: this.sentAt,
    openedAt: this.openedAt,
    unsubscribedAt: this.unsubscribedAt,
    createdAt: this.createdAt,
  };
};

export const EmailLog = mongoose.model('EmailLog', emailLogSchema);
