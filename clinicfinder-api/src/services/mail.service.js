// mail.service.js – sends the app's emails. Knows nothing about HTTP.
//
// Emails are sent in the background: the API answers straight away and never waits for the
// mail server. That keeps responses fast, and it keeps "forgot password" answering in the same
// time whether or not the email has an account (otherwise the delay would reveal it).
// A failed send is logged (without the code) and never crashes the request.
import { mailer, printsToConsole } from '../config/mailer.js';
import { config } from '../config/env.js';
import { logger } from '../loggers/logger.js';
import { passwordResetCodeEmail, passwordChangedEmail, emailVerificationCodeEmail, prescriptionEmail } from '../emails/templates.js';
import { writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const log = logger.child({ module: 'mail' });

// Automated browser tests (MAIL_OUTBOX_DIR, console transport only): keep a copy of each email as a JSON file
async function saveToOutbox(to, { subject, text }, kind) {
  if (!config.mail.outboxDir) return;
  try {
    await mkdir(config.mail.outboxDir, { recursive: true });
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
    await writeFile(join(config.mail.outboxDir, name), JSON.stringify({ to, subject, text, kind, at: new Date().toISOString() }));
  } catch (err) { log.warn({ kind }, `could not save the email to the outbox: ${err.message}`); }
}

async function deliver(to, { subject, text, html }, kind) {
  try {
    // replyTo: pressing "Reply" on any of our emails writes to the real support inbox
    const info = await mailer.sendMail({ from: config.mail.from, replyTo: config.supportEmail, to, subject, text, html });
    if (printsToConsole) {
      // Development only (MAIL_TRANSPORT=console): show the email so the flow can be tested without a mail account.
      // In production the transport is smtp and this branch never runs, so codes never reach the logs.
      log.info({ kind, to }, `email not sent (MAIL_TRANSPORT=console)\n──────── ${subject} ────────\n${text}\n────────────────────────────`);
      await saveToOutbox(to, { subject, text }, kind);
    } else {
      log.info({ kind, messageId: info.messageId }, 'email sent');
    }
  } catch (err) {
    // Not under "code": the logger hides every "*.code" field (reset codes), which would also hide EAUTH, ETIMEDOUT…
    log.error({ kind, smtpError: err.code, smtpResponse: err.response }, `email could not be sent: ${err.message}`);
  }
}

const inBackground = (fn) => { setImmediate(fn); };

export function sendPasswordResetCode(user, code) {
  inBackground(() => deliver(user.email, passwordResetCodeEmail({ name: user.fullName, language: user.language, code }), 'password-reset-code'));
}

export function sendEmailVerificationCode(user, code) {
  inBackground(() => deliver(user.email, emailVerificationCodeEmail({ name: user.fullName, language: user.language, code }), 'email-verification-code'));
}

export function sendPasswordChanged(user, { fromSettings = false } = {}) {
  inBackground(() => deliver(user.email, passwordChangedEmail({ name: user.fullName, language: user.language, fromSettings }), 'password-changed'));
}

/**
 * Emails a prescription PDF to the patient and WAITS for the mail server, so the doctor learns
 * at once whether it left. Throws on failure (the caller answers 502).
 * With MAIL_TRANSPORT=console nothing is sent: the email is printed and the PDF is saved in the
 * system's temp folder so it can be opened (its path is in the log).
 */
export async function sendPrescription(patient, { doctorName, code, date, link, pdf, fileName }) {
  const mail = prescriptionEmail({ name: patient.fullName, language: patient.language, doctorName, code, date, fileName, link });
  const info = await mailer.sendMail({
    from: config.mail.from, replyTo: config.supportEmail, to: patient.email,
    subject: mail.subject, text: mail.text, html: mail.html,
    attachments: [{ filename: fileName, content: pdf, contentType: 'application/pdf' }],
  });
  if (printsToConsole) {
    const saved = join(tmpdir(), `clinicfinder-${code}.pdf`);
    await writeFile(saved, pdf).catch(() => {});
    log.info({ kind: 'prescription', to: patient.email, attachment: fileName, savedTo: saved },
      `email not sent (MAIL_TRANSPORT=console)\n──────── ${mail.subject} ────────\n${mail.text}\n[attachment] ${fileName} (${Math.round(pdf.length / 1024)} KB) – copy saved to ${saved}\n────────────────────────────`);
  } else {
    log.info({ kind: 'prescription', messageId: info.messageId }, 'email sent');
  }
}
