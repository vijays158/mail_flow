// Checks whether the domain of an email address can receive email, using DNS (MX records).
//
// What this CAN tell us:    "gmial.com" or "my-fake-company.xyz" has no mail server -> reject.
// What it CANNOT tell us:   whether the mailbox "priya123@gmail.com" exists. Mail providers
//                           hide that on purpose (it would help spammers); only sending and
//                           watching for a bounce proves it.
//
// Rules (RFC 5321 / RFC 7505):
//   - MX records found                      -> OK
//   - "null MX" (MX 0 ".")                 -> domain explicitly accepts no email (e.g. example.com) -> reject
//   - no MX but an A/AAAA record            -> OK (mail servers fall back to the A record)
//   - domain does not exist                 -> reject
//   - DNS unreachable / timeout / broken    -> allow (we can't tell, so we don't block the user)
import dns from 'node:dns/promises';
import { env } from '../config/env.js';

const CACHE_MS = 60 * 60 * 1000; // remember answers for an hour
const TIMEOUT_MS = 5000;
const cache = new Map(); // domain -> { result, expires }

const realResolver = {
  resolveMx: (d) => dns.resolveMx(d),
  resolveA: (d) => dns.resolve4(d),
  resolveAAAA: (d) => dns.resolve6(d),
};
let resolver = realResolver;
let enabledForTesting = false;

const NOT_FOUND = new Set(['ENOTFOUND', 'ENODATA', 'NXDOMAIN']);

function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('DNS timeout'), { code: 'ETIMEOUT' })), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function hasAddressRecord(domain) {
  for (const lookup of [resolver.resolveA, resolver.resolveAAAA]) {
    try {
      if ((await withTimeout(lookup(domain))).length > 0) return true;
    } catch (err) {
      if (!NOT_FOUND.has(err.code)) throw err;
    }
  }
  return false;
}

// Some networks (offline laptops, sandboxes, captive portals) answer "not found" for EVERY name.
// Before rejecting a domain, make sure DNS works by looking up a domain that certainly has
// mail servers. If that fails too, we can't tell anything, so we allow the address.
const CANARY_DOMAIN = 'gmail.com';
let canary = { ok: null, expires: 0 };
async function dnsIsWorking() {
  if (canary.expires > Date.now()) return canary.ok;
  let ok;
  try {
    ok = (await withTimeout(resolver.resolveMx(CANARY_DOMAIN))).length > 0;
  } catch {
    ok = false;
  }
  canary = { ok, expires: Date.now() + 5 * 60 * 1000 };
  return ok;
}

async function lookupDomain(domain) {
  const result = await lookupDomainRaw(domain);
  if (!result.ok && domain !== CANARY_DOMAIN && !(await dnsIsWorking())) return { ok: true, verified: false };
  return result;
}

async function lookupDomainRaw(domain) {
  try {
    const records = await withTimeout(resolver.resolveMx(domain));
    const real = records.filter((r) => r.exchange && r.exchange !== '.');
    if (real.length > 0) return { ok: true, verified: true };
    if (records.length > 0) return { ok: false, reason: `${domain} does not accept email` };
    // Empty answer: fall through to the A-record check below.
  } catch (err) {
    if (!NOT_FOUND.has(err.code)) return { ok: true, verified: false }; // DNS problem: don't block
  }
  try {
    return (await hasAddressRecord(domain))
      ? { ok: true, verified: true }
      : { ok: false, reason: `The domain ${domain} does not exist or cannot receive email` };
  } catch {
    return { ok: true, verified: false };
  }
}

/**
 * Returns { ok: true, verified } or { ok: false, reason }.
 * `verified: false` means DNS couldn't be reached, so the address was allowed unchecked.
 */
export async function checkEmailDomain(email) {
  if (!env.EMAIL_DOMAIN_CHECK && !enabledForTesting) return { ok: true, verified: false };
  const domain = String(email).split('@').pop().toLowerCase();
  const cached = cache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = await lookupDomain(domain);
  // Don't cache "couldn't check" answers, so the next attempt tries DNS again.
  if (result.verified !== false || !result.ok) cache.set(domain, { result, expires: Date.now() + CACHE_MS });
  return result;
}

/** Checks many addresses, looking each domain up once. Returns Map(email -> result). */
export async function checkEmailDomains(emails) {
  const domains = [...new Set(emails.map((e) => e.split('@').pop().toLowerCase()))];
  const byDomain = new Map();
  // A few lookups at a time, so a big import doesn't flood the DNS server.
  for (let i = 0; i < domains.length; i += 10) {
    const chunk = domains.slice(i, i + 10);
    const results = await Promise.all(chunk.map((d) => checkEmailDomain(`x@${d}`)));
    chunk.forEach((d, j) => byDomain.set(d, results[j]));
  }
  return new Map(emails.map((e) => [e, byDomain.get(e.split('@').pop().toLowerCase())]));
}

// Tests replace DNS with a fake resolver (which also switches the check on);
// passing null restores real DNS and the normal setting.
export function setDnsResolverForTesting(fake) {
  resolver = fake ?? realResolver;
  enabledForTesting = Boolean(fake);
  cache.clear();
  canary = { ok: null, expires: 0 };
}
