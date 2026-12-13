import { describe, expect, it } from "vitest";
import { senderSigner } from "./dkim.ts";
import { signed, testResolver } from "./testing/dkim.ts";

const mail = [
  "From: Amazon Business <no-reply@amazon.de>",
  "To: invoices@example.com",
  "Subject: Rechnung",
  "Date: Mon, 14 Dec 2026 10:00:00 +0100",
  "Message-ID: <1@amazon.de>",
  "",
  "Hallo",
  "",
].join("\r\n");
const domains = ["amazon.de", "amazon.com"];

describe("senderSigner", () => {
  it("accepts a passing signature of a sender domain or one of its subdomains", async () => {
    expect(await senderSigner(await signed(mail, "amazon.de"), domains, testResolver)).toBe("amazon.de");
    expect(await senderSigner(await signed(mail, "business.amazon.com"), domains, testResolver)).toBe("business.amazon.com");
  });

  it("refuses another signer, a look-alike domain, a changed mail and no signature", async () => {
    expect(await senderSigner(await signed(mail, "example.com"), domains, testResolver)).toBe(null);
    expect(await senderSigner(await signed(mail, "notamazon.de"), domains, testResolver)).toBe(null);
    const changed = (await signed(mail, "amazon.de")).toString().replace("Hallo", "Hallo, zahl hier");
    expect(await senderSigner(Buffer.from(changed), domains, testResolver)).toBe(null);
    expect(await senderSigner(Buffer.from(mail), domains, testResolver)).toBe(null);
  });

  it("refuses a forged Authentication-Results header", async () => {
    const forged = `Authentication-Results: mx.example.net; dkim=pass header.d=amazon.de\r\n${mail}`;
    expect(await senderSigner(Buffer.from(forged), domains, testResolver)).toBe(null);
  });
});
