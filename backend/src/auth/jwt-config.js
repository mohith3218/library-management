import nodemailer from "nodemailer";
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
  const smtp = env.LIBFLOW_SMTP_URL;
  const from = env.LIBFLOW_MAIL_FROM;
  if (!smtp || !from) throw new Error("Configure SMTP and the authentication sender address.");
  const transport = nodemailer.createTransport(smtp, { requireTLS: true });
  return {
    secret,
    origin: url.origin,
    secure,
    bcryptCost: 12,
    async sendReset(email, link) {
      await transport.sendMail({
        from,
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
