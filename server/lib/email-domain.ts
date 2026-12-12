import { promises as dns } from "node:dns";

/**
 * Domain-level checks for addresses used at registration.
 *
 * IMPORTANT SCOPE NOTE: none of this can tell whether a specific mailbox exists.
 * "sdd@gmail.com" passes every check here, because gmail.com genuinely accepts
 * mail and Gmail refuses to disclose which mailboxes are real (it answers the
 * same way for every address, specifically to prevent account enumeration).
 * Proving a mailbox exists requires sending it a verification link.
 *
 * What these checks *do* catch: domains that cannot receive mail at all
 * (typos like "gmial.con", invented domains) and known throwaway providers.
 */

/** Well-known disposable / throwaway mail providers. */
const DISPOSABLE_DOMAINS = new Set([
  "10minutemail.com",
  "dispostable.com",
  "fakeinbox.com",
  "getnada.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "mailinator.com",
  "maildrop.cc",
  "sharklasers.com",
  "temp-mail.org",
  "tempmail.com",
  "throwawaymail.com",
  "trashmail.com",
  "yopmail.com",
]);

export function isDisposableDomain(domain: string): boolean {
  return DISPOSABLE_DOMAINS.has(domain.trim().toLowerCase());
}

/** Cached MX answers — a domain's ability to receive mail rarely changes. */
const mxCache = new Map<string, boolean>();

const DNS_TIMEOUT_MS = 3000;

/**
 * Can this domain receive email?
 *
 * Returns true/false when DNS gives a definitive answer, and **null when we
 * cannot tell** — a timeout, or no network at all. Callers must treat null as
 * "allow", so that a dropped connection during a demo cannot block registration.
 */
export async function domainAcceptsMail(
  domain: string,
): Promise<boolean | null> {
  const host = domain.trim().toLowerCase();

  const cached = mxCache.get(host);
  if (cached !== undefined) return cached;

  try {
    const records = await Promise.race([
      dns.resolveMx(host),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("dns-timeout")), DNS_TIMEOUT_MS),
      ),
    ]);

    const accepts =
      records.length > 0 && records.some((record) => record.exchange);
    mxCache.set(host, accepts);
    return accepts;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    // The domain itself does not exist — no fallback, nothing can receive mail
    // there. Checking for an A record here would be a mistake: many ISPs hijack
    // NXDOMAIN and answer with an ad-page address, which would make every
    // typo'd domain look valid.
    if (code === "ENOTFOUND" || code === "NXDOMAIN") {
      mxCache.set(host, false);
      return false;
    }

    // ENODATA means the domain exists but publishes no MX record. A handful of
    // domains still accept mail on their A record, so this one is worth a look.
    if (code === "ENODATA") {
      try {
        await dns.resolve(host);
        mxCache.set(host, true);
        return true;
      } catch {
        mxCache.set(host, false);
        return false;
      }
    }

    // Timeout, offline, DNS server failure — genuinely unknown, so the caller
    // allows the registration rather than blocking it.
    return null;
  }
}

export interface EmailDomainCheck {
  ok: boolean;
  error?: string;
}

/**
 * Validates the domain half of an address at registration time.
 * Assumes the syntax has already passed isValidEmail().
 */
export async function checkEmailDomain(
  email: string,
): Promise<EmailDomainCheck> {
  const domain = email.slice(email.indexOf("@") + 1).toLowerCase();

  if (isDisposableDomain(domain)) {
    return {
      ok: false,
      error: "Please use a permanent email address, not a temporary one",
    };
  }

  const accepts = await domainAcceptsMail(domain);
  if (accepts === false) {
    return {
      ok: false,
      error: `"${domain}" cannot receive email. Please check the spelling of your address.`,
    };
  }

  // null → could not verify (offline / DNS timeout). Allow rather than block.
  return { ok: true };
}
