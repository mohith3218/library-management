import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";

export function createLibraryMailer(
  env = process.env,
  previewDir = fileURLToPath(new URL("../../mail-preview/", import.meta.url)),
) {
  const mode = env.LIBFLOW_MAIL_MODE || "preview";
  if (!["preview", "smtp"].includes(mode))
    throw new Error("Choose preview or smtp for library mail.");
  let transport;
  if (mode === "preview") {
    transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  } else {
    try {
      const url = new URL(env.LIBFLOW_SMTP_URL);
      if (!["smtp:", "smtps:"].includes(url.protocol) || !url.hostname || !env.LIBFLOW_MAIL_FROM)
        throw Error();
      const secure = url.protocol === "smtps:";
      transport = nodemailer.createTransport({
        host: url.hostname,
        port: Number(url.port || (secure ? 465 : 587)),
        secure,
        requireTLS: !secure,
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000,
        ...(url.username && {
          auth: { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) },
        }),
      });
    } catch {
      throw new Error("Configure a valid SMTP URL and sender before enabling SMTP.");
    }
  }
  return async (message) => {
    const result = await transport.sendMail({
      ...message,
      from: env.LIBFLOW_MAIL_FROM || "LibFlow 360 <library@libflow.test>",
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (mode === "smtp") {
      if (!result.accepted?.length) throw new Error("The mail provider did not accept delivery.");
      return "sent";
    }
    await mkdir(previewDir, { recursive: true, mode: 0o700 });
    await writeFile(join(previewDir, randomUUID() + ".eml"), result.message, {
      flag: "wx",
      mode: 0o600,
    });
    return "previewed";
  };
}

export function loanEmail(delivery, title) {
  const book = `“${title}”`;
  const amount = `₹${((delivery.amountPaise ?? 0) / 100).toFixed(2)}`;
  const templates = {
    issued: [
      "Book issue confirmation",
      `${book} was issued to you. Return it by ${delivery.dueDate}.`,
    ],
    returned: [
      "Book return confirmation",
      `${book} was returned on ${delivery.returnedOn}.${delivery.amountPaise ? ` The overdue fine is ${amount}.` : ""}`,
    ],
    upcoming: ["Book due soon", `${book} is due on ${delivery.dueDate}.`],
    overdue: [
      "Book overdue",
      `${book} was due on ${delivery.dueDate}. Please return it to the library.`,
    ],
    "fine-paid": [
      "Fine payment confirmation",
      `Your payment of ${amount} for ${book} was recorded.`,
    ],
  };
  const [subject, message] = templates[delivery.kind];
  return { subject: `LibFlow 360 · ${subject}`, text: `${message}\n\nLibFlow 360` };
}
