/** Gmail sender. With MAIL_CAPTURE_FILE set (automatic tests), mails are written to that file instead of sent. */
import nodemailer from "nodemailer";
import { appendFileSync } from "node:fs";

type Mail = { from?: string; to?: string; bcc?: string; replyTo?: string; subject?: string; text?: string };

export function mailTransport(user: string, pass: string) {
  const file = process.env.MAIL_CAPTURE_FILE;
  if (file)
    return {
      sendMail: async (m: Mail) => {
        appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...m }) + "\n");
        return { messageId: "captured" };
      },
    };
  return nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
}
