'use strict';
const nodemailer = require('nodemailer');
const { IS_PROD } = require('../config/env');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Initialize transporter from environment variables
function getTransporter() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

/**
 * Send 6-digit password reset code to user's real email
 */
async function sendPasswordResetEmail(toEmail, code, displayName = 'Student') {
  const transporter = getTransporter();
  const safeDisplayName = escapeHtml(displayName);
  const safeCode = escapeHtml(code);

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>CampusReady AI Password Reset</title>
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px;">
      <div style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06);">
        <div style="background: linear-gradient(135deg, #2563eb, #1d4ed8); padding: 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.02em;">
            CampusReady <span style="color: #93c5fd;">AI</span>
          </h1>
          <p style="color: #bfdbfe; font-size: 13px; margin: 6px 0 0;">Institutional Examination & Placement System</p>
        </div>

        <div style="padding: 32px 28px;">
          <h2 style="color: #0f172a; font-size: 18px; margin: 0 0 12px; font-weight: 700;">
            Password Reset Verification
          </h2>
          <p style="color: #475569; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
            Hello <strong>${safeDisplayName}</strong>,<br>
            We received a request to reset your password for your registered CampusReady account. Enter the 6-digit verification code below in the portal to continue:
          </p>

          <div style="background: #eff6ff; border: 2px dashed #93c5fd; border-radius: 12px; padding: 18px; text-align: center; margin: 0 0 24px;">
            <div style="color: #64748b; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 6px;">
              Your 6-Digit Security Code
            </div>
            <div style="font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #1d4ed8;">
              ${safeCode}
            </div>
          </div>

          <p style="color: #64748b; font-size: 13px; line-height: 1.5; margin: 0 0 8px;">
            • This code expires in <strong>10 minutes</strong>.
          </p>
          <p style="color: #64748b; font-size: 13px; line-height: 1.5; margin: 0;">
            • If you did not request this password reset, you can safely ignore this email. Your current password remains active.
          </p>
        </div>

        <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; font-size: 12px; color: #94a3b8;">
          CampusReady AI · Automated Placement & Anti-Cheat Platform
        </div>
      </div>
    </body>
    </html>
  `;

  if (!transporter) {
    console.warn('[MAILER WARNING] SMTP credentials not found in backend/.env!');
    if (!IS_PROD) {
      console.warn(`[MAILER DEV] Password reset code generated for ${toEmail} (SMTP not configured).`);
    }
    return {
      sent: false,
      reason: 'SMTP credentials not configured in backend/.env'
    };
  }

  try {
    const fromAddress = process.env.EMAIL_FROM || `"CampusReady AI" <${process.env.SMTP_USER}>`;
    const info = await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject: `CampusReady AI - Your Password Reset Code: ${code}`,
      text: `Hello ${displayName},\n\nYour password reset verification code is: ${code}\n\nThis code will expire in 10 minutes.\n\nCampusReady AI`,
      html: htmlContent
    });

    console.log(`[MAILER SUCCESS] Real email dispatched to ${toEmail}. Message ID: ${info.messageId}`);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[MAILER ERROR] Failed to send real email to ${toEmail}:`, err.message);
    throw err;
  }
}

module.exports = {
  sendPasswordResetEmail
};
