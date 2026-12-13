// Offers for the house, from the Lewiston Savings Ledger (the research app on the tailnet). nukebox reads the Ledger's
// API every few hours and posts a cleaned copy to the household's deals feed; the phones read the feed, so they never
// need Tailscale. This only copies what the Ledger already published: it never logs in to a store, clips a coupon,
// or marks anything verified that the Ledger didn't.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const house = () => JSON.parse(fs.readFileSync(path.join(HERE, 'house.json'), 'utf8'));
const LEDGER = () => process.env.LEDGER_URL || house().ledger; // the Ledger's tailnet address lives in house.json (not in the repo)
const URL_ = 'https://rmshsswlodfvdffnlqdy.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU', EVERY = 6 * 36e5;

const str = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : '';
const num = v => Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : 0;
const day = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : null;
const link = v => typeof v === 'string' && /^https:\/\/[^\s"'<>`]+$/i.test(v) ? v.slice(0, 400) : '';
const CHAN = new Set(['online', 'in-person', 'both']), STAT = new Set(['verified', 'check-required', 'expired']), KIND = new Set(['fixed', 'percent', 'unknown']);
export function cleanDeal(d) {
  const c = d?.calculation || {};
  return {
    id: str(d.id, 80), store: str(d.store, 40), item: str(d.item, 160), category: str(d.category, 40),
    offerClass: str(d.offerClass, 40), couponType: str(d.couponType, 60), value: num(d.value), valueLabel: str(d.valueLabel, 60),
    calculation: { kind: KIND.has(c.kind) ? c.kind : 'unknown', amount: num(c.amount), minimumQuantity: Math.max(1, Math.floor(Number(c.minimumQuantity) || 1)), application: ['once', 'per-item', 'per-group'].includes(c.application) ? c.application : 'once' },
    requirements: str(d.requirements, 400), startDate: day(d.startDate), endDate: day(d.endDate), channel: CHAN.has(d.channel) ? d.channel : 'both',
    geography: str(d.geography, 160), status: STAT.has(d.status) ? d.status : 'check-required', validationNote: str(d.validationNote, 400),
    validatedAt: str(d.validatedAt, 30), sourceUrl: link(d.sourceUrl), examplePrice: num(d.examplePrice), stackable: d.stackable === true,
  };
}
const cleanPolicy = p => ({ store: str(p.store, 40), stacking: str(p.stacking, 400), online: str(p.online, 400), confidence: str(p.confidence, 20), validatedAt: str(p.validatedAt, 30), sourceUrl: link(p.sourceUrl), policyUpdated: day(p.policyUpdated) });

async function get(u) { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${u} HTTP ${r.status}`); return r.json(); }
let running = null, lastRun = 0;
export const refreshDeals = code => running ||= run(code).finally(() => { running = null; });
async function run(code) {
  const base = LEDGER().replace(/\/+$/, '');
  const [deals, policies] = await Promise.all([get(base + '/api/deals'), get(base + '/api/policies')]);
  if (!Array.isArray(deals) || !Array.isArray(policies)) throw new Error('the Ledger sent something unexpected');
  const clean = deals.map(cleanDeal).filter(d => d.id && d.item).slice(0, 400);
  const r = await fetch(URL_ + 'shelfstock_deals_put', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code, p_deals: clean, p_policies: policies.map(cleanPolicy).slice(0, 30), p_source: 'Lewiston Savings Ledger' }), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`deals_put HTTP ${r.status} ${await r.text()}`);
  lastRun = Date.now();
  const ch = await r.json();
  return { deals: clean.length, added: ch.added?.length || 0, gone: ch.gone?.length || 0, changed: ch.changed?.length || 0 };
}
export function dealsEvery(code, log = console.log) {
  const go = async () => { try { log(new Date().toISOString(), 'deals', JSON.stringify(await refreshDeals(code))); } catch (e) { log(new Date().toISOString(), 'deals failed:', e.message); } };
  setTimeout(go, 20000); setInterval(go, EVERY).unref?.();
}
export const dealsStatus = () => ({ last: lastRun });
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await refreshDeals(house().code));
