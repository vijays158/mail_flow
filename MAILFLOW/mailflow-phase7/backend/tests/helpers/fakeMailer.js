// A fake Nodemailer transporter: records messages instead of sending them,
// and can simulate SMTP failures for specific recipients.
export function createFakeMailer() {
  const sent = [];
  const failures = new Map(); // email -> [error, error, ...] thrown on successive attempts
  const attempts = new Map();

  return {
    sent,
    attempts,
    // failWith('a@x.com', smtpError(550, '...'))           -> fails every time
    // failWith('a@x.com', smtpError(421, '...'), { times: 1 }) -> fails once, then succeeds
    failWith(email, error, { times = Infinity } = {}) {
      failures.set(email, { error, times });
    },
    async sendMail(message) {
      const to = typeof message.to === 'string' ? message.to : message.to.address;
      attempts.set(to, (attempts.get(to) ?? 0) + 1);
      const failure = failures.get(to);
      if (failure && failure.times > 0) {
        failure.times -= 1;
        throw failure.error;
      }
      sent.push({ ...message, toAddress: to });
      return { messageId: `<${sent.length}@test>`, envelope: {}, response: '250 OK' };
    },
    async verify() {
      return true;
    },
  };
}

export function smtpError(responseCode, text) {
  const err = new Error(text);
  err.responseCode = responseCode;
  err.response = `${responseCode} ${text}`;
  return err;
}
