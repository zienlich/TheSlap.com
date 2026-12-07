import nodemailer from "nodemailer";

const supportMailbox = "shadowcorporacao@gmail.com";

export async function sendPasswordResetCode(to: string, code: string) {
  const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!appPassword) throw new Error("PASSWORD_RESET_EMAIL_NOT_CONFIGURED");

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: supportMailbox, pass: appPassword },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  await transporter.sendMail({
    from: `TheSlap.com 2.0 <${supportMailbox}>`,
    to,
    subject: "Seu código de recuperação — TheSlap.com 2.0",
    text: `Seu código de recuperação é: ${code}\n\nEle expira em 15 minutos e só pode ser usado uma vez. Se você não solicitou esta recuperação, ignore este e-mail. Nunca compartilhe este código.`,
    html: `<p>Seu código de recuperação do TheSlap.com 2.0 é:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>Ele expira em 15 minutos e só pode ser usado uma vez.</p><p>Se você não solicitou esta recuperação, ignore este e-mail. Nunca compartilhe este código.</p>`,
  });
}
