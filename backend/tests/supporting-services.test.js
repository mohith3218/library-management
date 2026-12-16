// @vitest-environment node
import { mkdtemp, readdir, readFile, unlink, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { once } from "node:events";
import { expect, it } from "vitest";
import { createLibraryMailer, loanEmail } from "../src/services/library-mail.js";

it("renders issue, return, upcoming, overdue, and fine payment emails", () => {
  const payload = { dueDate: "2026-12-20", returnedOn: "2026-12-25", amountPaise: 1000 };
  const expected = {
    issued: "2026-12-20",
    returned: "₹10.00",
    upcoming: "due on 2026-12-20",
    overdue: "was due on 2026-12-20",
    "fine-paid": "₹10.00",
  };
  for (const [kind, text] of Object.entries(expected)) {
    expect(loanEmail({ ...payload, kind }, "<Synthetic Title>")).toMatchObject({
      subject: expect.stringContaining("LibFlow 360"),
      text: expect.stringContaining(text),
    });
    expect(loanEmail({ ...payload, kind }, "<Synthetic Title>").html).toBeUndefined();
  }
});

it("reports failure when a local SMTP server refuses delivery", async () => {
  const server = createServer((socket) => socket.end("421 Temporary service failure\r\n"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const send = createLibraryMailer({
      LIBFLOW_MAIL_MODE: "smtp",
      LIBFLOW_SMTP_URL: "smtp://127.0.0.1:" + server.address().port,
      LIBFLOW_MAIL_FROM: "sender@example.test",
    });
    await expect(
      send({ to: "synthetic@example.test", subject: "Test", text: "Test" }),
    ).rejects.toMatchObject({
      responseCode: 421,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

it("previews local mail even when an SMTP URL exists, and requires explicit complete SMTP configuration", async () => {
  const dir = await mkdtemp(join(tmpdir(), "libflow-mail-"));
  try {
    const sender = createLibraryMailer(
      { LIBFLOW_SMTP_URL: "smtp://unreachable.example.test" },
      dir,
    );
    expect(
      await sender({
        to: "synthetic@example.test",
        subject: "Preview test",
        text: "Synthetic message",
      }),
    ).toBe("previewed");
    const [name] = await readdir(dir);
    expect(await readFile(join(dir, name), "utf8")).toContain("Subject: Preview test");
    expect(() => createLibraryMailer({ LIBFLOW_MAIL_MODE: "smtp" }, dir)).toThrow(
      "Configure a valid SMTP URL",
    );
  } finally {
    for (const file of await readdir(dir)) await unlink(join(dir, file));
    await rmdir(dir);
  }
});
