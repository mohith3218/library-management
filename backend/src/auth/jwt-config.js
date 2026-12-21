import { createLibraryMailer } from "../services/library-mail.js";
import { passwordFits } from "./jwt-service.js";
export function jwtConfig(env = process.env) {
  const secret = env.LIBFLOW_JWT_SECRET ?? "";
  if (!/^[a-fA-F0-9]{64,}$/.test(secret))
    throw new Error("Configure a random hexadecimal JWT secret of at least 32 bytes.");
  const url = URL.parse(env.LIBFLOW_AUTH_ORIGIN ?? "");
  if (!url) throw new Error("Configure an exact browser origin for JWT staging.");
  const secure = url.protocol === "https:";
  if (
    (!secure &&
      !(
        env.NODE_ENV !== "production" &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    url.origin !== env.LIBFLOW_AUTH_ORIGIN
  ) {
    throw new Error("Configure an exact HTTPS origin, or a development loopback origin.");
  }
  const sendMail = createLibraryMailer(env);
  const activationMode = env.LIBFLOW_AUTH_ACTIVATION_MODE || "email";
  if (!["email", "password"].includes(activationMode))
    throw new Error("Choose email or password account activation.");
  const mailMode = env.LIBFLOW_MAIL_MODE || "preview";
  let chiefEnrollment;
  if (env.LIBFLOW_BOOTSTRAP_CHIEF === "true") {
    const email = env.LIBFLOW_BOOTSTRAP_CHIEF_EMAIL?.trim().toLowerCase() ?? "";
    const name = env.LIBFLOW_BOOTSTRAP_CHIEF_NAME?.trim() ?? "";
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 320 ||
      name.length < 2 ||
      name.length > 160
    )
      throw new Error("Configure a valid initial Chief Librarian name and email.");
    if (activationMode === "password") {
      const password = env.LIBFLOW_BOOTSTRAP_CHIEF_PASSWORD ?? "";
      if (password.length < 15 || !passwordFits(password))
        throw new Error(
          "Configure a strong initial Chief Librarian password of at least 15 characters and at most 72 UTF-8 bytes.",
        );
      chiefEnrollment = { email, name, password };
    } else {
      if (env.NODE_ENV === "production" && mailMode !== "smtp")
        throw new Error("Production Chief Librarian enrollment requires SMTP email delivery.");
      chiefEnrollment = { email, name };
    }
  }
  return {
    secret,
    origin: url.origin,
    secure,
    bcryptCost: 12,
    activationMode,
    mailMode,
    chiefEnrollment,
    sendMail,
    async sendReset(email, link) {
      await sendMail({
        to: email,
        subject: "Set your LibFlow 360 password",
        text:
          "Use this single-use link within 20 minutes to confirm your address or reset your password.\n\n" +
          link +
          "\n\nIf you did not request this, ignore this message.",
      });
    },
  };
}
