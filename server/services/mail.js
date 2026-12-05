import nodemailer from "nodemailer";
// Works with any SMTP provider. For Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=you@gmail.com,
// SMTP_PASS=<a 16-letter App Password from https://myaccount.google.com/apppasswords>.
export const mailEnabled = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const port = Number(process.env.SMTP_PORT || 465);
const tx = mailEnabled && nodemailer.createTransport({
  host: process.env.SMTP_HOST, port, secure: port === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

export const appUrl = () => (process.env.APP_URL || process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");

// Sends an email with one button. Without SMTP settings the link is printed to the server log (handy locally).
export async function sendMail(to, subject, intro, buttonText, link) {
  if (!mailEnabled) { console.log(`[mail disabled] ${subject} for ${to}: ${link}`); return false; }
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  await tx.sendMail({
    from: process.env.MAIL_FROM || `QnA <${process.env.SMTP_USER}>`, to, subject,
    text: `${intro}\n\n${link}\n\nIf you did not ask for this, ignore this email.`,
    html: `<div style="font-family:sans-serif;max-width:480px"><h2>QnA</h2><p>${esc(intro)}</p>
      <p><a href="${esc(link)}" style="background:#3a4fe0;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">${esc(buttonText)}</a></p>
      <p style="color:#888;font-size:13px">If you did not ask for this, ignore this email.</p></div>`,
  });
  return true;
}
