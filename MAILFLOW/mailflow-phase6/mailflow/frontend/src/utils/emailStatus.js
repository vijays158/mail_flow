// What each delivery status really means. "Sent" and "Opened" are deliberately different:
//   Sent   = the SMTP server ACCEPTED the email. It does not prove it reached the inbox.
//   Opened = accepted AND the recipient's email client loaded the tracking image.
//            Missed when images are blocked; can be triggered by privacy proxies that preload images.
export const EMAIL_STATUS_LABELS = { pending: 'Pending', sent: 'Sent', failed: 'Failed', opened: 'Opened' };

export const EMAIL_STATUS_HELP = {
  pending: 'Waiting to be sent',
  sent: 'Accepted by the SMTP server. Not proof that it reached the inbox.',
  failed: 'Could not be sent. See the reason.',
  opened: "Accepted, and the recipient's email client loaded the tracking image",
};
