// The mailbox the e-invoices arrive in. It is the owner's own (ADR 0003), so this module asks the server only for mail addressed to
// BOOKS_MAIL_ADDRESS since BOOKS_START_DATE, checks each envelope again for that exact address, fetches with BODY.PEEK (nothing is marked
// seen) and moves only those mails, only into the three folders BOOKS_IMAP_*_FOLDER name. The router sees only the Mailbox type, so
// its tests use a fake.
import { ImapFlow } from "imapflow";
import type { Folder } from "./config.ts";
import type { Runtime } from "./runtime.ts";

export type Mail = { uid: number; source: Buffer };
export type { Folder };
export const FOLDERS: Folder[] = ["booked", "unclear", "rejected"];

export type Mailbox = {
  /** The mails to the address, oldest first. */
  mails(): Promise<Mail[]>;
  move(uid: number, to: Folder): Promise<void>;
  close(): Promise<void>;
};

type Envelope = { to?: { address?: string }[]; cc?: { address?: string }[] };
/** Whether the envelope names the address itself, not just something containing it. */
export const addressedTo = (env: Envelope | undefined, address: string): boolean =>
  [...(env?.to ?? []), ...(env?.cc ?? [])].some((a) => a.address?.toLowerCase() === address);

/** Opens the configured folder over IMAPS; the folders decided mail goes to are made when missing. */
export async function openMailbox(rt: Runtime): Promise<Mailbox> {
  const { host, port, user, password, folder, address } = rt.config.imap;
  /** A folder as its levels, so the server's own delimiter joins them. */
  const levels = (f: Folder) => rt.config.imap.folders[f].split("/").filter(Boolean);
  const client = new ImapFlow({ host, port, secure: true, auth: { user: user ?? "", pass: password ?? "" }, logger: false });
  await client.connect();
  const paths: Partial<Record<Folder, string>> = {};
  try {
    for (const f of FOLDERS) {
      try {
        paths[f] = (await client.mailboxCreate(levels(f))).path;
      } catch {
        // A server that says "exists" without RFC 5530's code: the move names the folder by its parts.
      }
    }
    await client.mailboxOpen(folder);
  } catch (e) {
    await client.logout().catch(() => {});
    throw e;
  }
  return {
    mails: async () => {
      const uids = await client.search({ to: address, since: new Date(`${rt.config.startDate}T00:00:00Z`) }, { uid: true });
      if (!uids || uids.length === 0) return [];
      const found = await client.fetchAll(uids.join(","), { uid: true, envelope: true }, { uid: true });
      const ours = found.filter((m) => addressedTo(m.envelope, address)).map((m) => m.uid);
      const mails: Mail[] = [];
      for (const uid of ours.sort((a, b) => a - b)) {
        const m = await client.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
        if (m && m.source) mails.push({ uid, source: m.source });
      }
      return mails;
    },
    move: async (uid, to) => {
      const done = await client.messageMove(String(uid), paths[to] ?? levels(to), { uid: true });
      if (!done) throw new Error(`mailbox: moving a mail to the ${to} folder failed`);
    },
    close: async () => {
      await client.logout().catch(() => {});
    },
  };
}
