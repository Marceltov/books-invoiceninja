// DKIM for tests: a key made per test run, a mail signed with it, and a resolver that answers the key's TXT record, so no test asks DNS.
import { generateKeyPairSync } from "node:crypto";
import { dkimSign } from "mailauth";
import type { Resolver } from "../dkim.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const record = `v=DKIM1; k=rsa; p=${publicKey.export({ type: "spki", format: "der" }).toString("base64")}`;

/** Answers `<selector>._domainkey.<domain>` for every domain with the test key; nothing else. */
export const testResolver: Resolver = async (name, type) => {
  if (type === "TXT" && name.includes("._domainkey.")) return [[record]];
  const e = new Error(`no ${type} for ${name}`) as Error & { code: string };
  e.code = "ENOTFOUND";
  throw e;
};

/** The mail with a DKIM-Signature of `domain` in front. */
export async function signed(mail: string, domain: string): Promise<Buffer> {
  const r = await dkimSign(mail, {
    signatureData: [{ signingDomain: domain, selector: "test", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }],
  });
  return Buffer.from(r.signatures + mail);
}
