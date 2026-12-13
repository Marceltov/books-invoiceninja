// Whether a mail is the sender's: a DKIM signature of one of BOOKS_SENDER_DKIM_DOMAINS (or a subdomain) that passes, checked by the service
// itself against the key in DNS, not read from a header someone could have written (ADR 0003).
import { dkimVerify } from "mailauth";

export type Resolver = (domain: string, rrtype: string) => Promise<string[][] | string[]>;

const ofDomain = (signer: string, domains: string[]) => domains.some((d) => signer === d || signer.endsWith(`.${d}`));

/** The domain of a passing signature of one of `domains`, or null. A broken mail is null, never an error. */
export async function senderSigner(source: Buffer, domains: string[], resolver?: Resolver): Promise<string | null> {
  try {
    const r = await dkimVerify(source, resolver ? { resolver } : {});
    for (const s of r.results) {
      const signer = s.signingDomain?.toLowerCase();
      if (s.status.result === "pass" && signer && ofDomain(signer, domains)) return signer;
    }
  } catch {
    return null;
  }
  return null;
}
