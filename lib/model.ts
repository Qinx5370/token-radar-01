// Token launch radar — value model, pre-token filter and farm plans.
//
// The board ranks protocols that record no token yet by an implied launch
// value derived only from the sealed snapshot's own figures: TVL, the
// seven-day TVL change, how long the protocol has run, and how many chains
// it runs on. No protocol name is special-cased anywhere in this file.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source?: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelBreakdown {
  base_value_usd: number;
  growth_mult: number;
  maturity_mult: number;
  breadth_mult: number;
  age_days: number;
  chains_count: number;
  tvl_usd: number;
  change_7d: number | null;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  watchlist: boolean;
  risk: string;
  model: ModelBreakdown;
}

// --- Pre-token rule (the house rule, restated from the task) -------------
//
// A protocol records no token when both gecko_id and symbol are null. It is
// kept only if its category is not a bridge / staking / restaking / CEX
// product, its name carries no whole word wrapped, staked or staking, it
// does not begin with an exchange name, and it does not end in a version
// marker such as V2 or 2.0.

const EXCLUDED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

const EXCHANGE_PREFIXES = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

export function recordsNoToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

export function isPreToken(p: SnapshotProtocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix))) return false;
  if (/\s(v\d+|V\d+|\d+\.\d+)$/.test(p.name)) return false;
  return true;
}

// --- Age, growth, maturity, breadth --------------------------------------

export function ageDays(p: SnapshotProtocol, asOf: string): number {
  if (!p.listed_at) return 0;
  const start = Date.parse(p.listed_at.slice(0, 10));
  const end = Date.parse(asOf.slice(0, 10));
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - start) / 86400000));
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function growthMult(change7d: number | null): number {
  const g = change7d ?? 0;
  const sign = g > 0 ? 1 : g < 0 ? -1 : 0;
  const raw = 1 + 0.45 * sign * Math.log(1 + Math.abs(g) / 50);
  return clamp(raw, 0.2, 6.0);
}

export function maturityMult(age: number): number {
  return 0.6 + (Math.min(age, 1095) / 1095) * 0.4;
}

export function breadthMult(chainsCount: number): number {
  return 1 + 0.03 * Math.min(Math.max(0, chainsCount - 1), 10);
}

// One function scores every row. Implied value is the entry's own claim:
// a quarter of TVL, adjusted for growth, maturity and chain breadth.
export function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
): { implied: number; breakdown: ModelBreakdown } {
  const age = ageDays(p, asOf);
  const gm = growthMult(p.change_7d);
  const mm = maturityMult(age);
  const bm = breadthMult(p.chains.length);
  const base = p.tvl_usd * 0.25;
  const implied = Math.round(base * gm * mm * bm);
  return {
    implied,
    breakdown: {
      base_value_usd: Math.round(base),
      growth_mult: gm,
      maturity_mult: mm,
      breadth_mult: bm,
      age_days: age,
      chains_count: p.chains.length,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
    },
  };
}

// --- Gas costs and farm plans --------------------------------------------

const GAS_BY_CHAIN: Record<string, string> = {
  Ethereum: "$5.00",
  Solana: "$0.01",
  Arbitrum: "$0.20",
  Optimism: "$0.20",
  Base: "$0.20",
  Polygon: "$0.20",
  "zkSync Era": "$0.20",
  Linea: "$0.20",
  Blast: "$0.20",
  Scroll: "$0.20",
  Mantle: "$0.20",
  BSC: "$0.10",
  Avalanche: "$0.30",
  Sui: "$0.05",
  Aptos: "$0.05",
};

export function gasFor(chain: string): string {
  return GAS_BY_CHAIN[chain] ?? "$0.50";
}

function money(n: number): string {
  return "$" + n.toLocaleString("en-US");
}

function farmingAmount(tvl: number): number {
  if (tvl >= 1_000_000_000) return 2000;
  if (tvl >= 100_000_000) return 1000;
  return 500;
}

function coreAction(p: SnapshotProtocol, amount: string): string {
  const name = p.name;
  switch (p.category) {
    case "Lending":
      return `Supply ${amount} of stablecoins to ${name}'s lending market, keep borrowing under 50% loan-to-value, and hold the position for at least 4 weeks so the activity counts as sustained use rather than a single deposit.`;
    case "Dexs":
      return `Provide ${amount} of liquidity to ${name}'s largest pool on its main chain, keep the position in range for at least 4 weeks, and collect the trading fees instead of withdrawing after the first day.`;
    case "Yield":
    case "Yield Aggregator":
      return `Deposit ${amount} into ${name}'s highest-yield vault, turn on auto-compounding, and leave it running for at least 4 weeks so the position shows as a real user rather than a one-day deposit.`;
    case "Derivatives":
    case "Options":
    case "Options Vault":
    case "Interest Rate Derivatives":
      return `Open a small hedged position worth ${amount} on ${name}, close it only after at least 2 weeks, and repeat once a month so the account builds a history of real trading volume.`;
    case "CDP":
    case "CDP Manager":
      return `Lock ${amount} of collateral in ${name}, mint stablecoins against no more than 40% of it, and keep the vault healthy for at least 4 weeks before repaying.`;
    case "Restaking":
    case "Staking Pool":
      return `Stake ${amount} through ${name}'s main staking flow, keep it staked for at least 4 weeks, and restake any rewards instead of claiming and leaving.`;
    case "Farm":
      return `Deposit ${amount} into ${name}'s main farm, harvest rewards weekly, and re-deposit the harvest for at least 4 weeks so the farm records repeated activity.`;
    case "RWA":
      return `Buy ${amount} of ${name}'s tokenised real-world asset position, hold it for at least 4 weeks, and keep the same wallet for the whole period so the holding is easy to trace.`;
    case "Prediction Market":
      return `Place ${amount} across at least three separate markets on ${name} over 4 weeks, settle each position, and keep a record of the outcomes for the claim window.`;
    case "Payments":
      return `Route ${amount} of real payments through ${name} over 4 weeks, in several transactions rather than one, and keep the same wallet for every payment.`;
    case "Stablecoin Issuer":
      return `Mint ${amount} of ${name}'s stablecoin against collateral, hold it for at least 4 weeks, and redeem only after the holding period so the mint counts as sustained use.`;
    default:
      return `Use ${name}'s main product with ${amount}, keep the position open for at least 4 weeks, and repeat the core action weekly so the account shows sustained use rather than a single visit.`;
  }
}

export function farmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains[0] ?? "Ethereum";
  const gas = gasFor(chain);
  const amountText = money(farmingAmount(p.tvl_usd));
  return [
    `Move ${amountText} to ${chain} for ${p.name}: bridge or buy on that chain, allow 15 to 30 minutes for confirmation, and keep about ${gas} aside for gas on each transaction.`,
    coreAction(p, amountText),
    `Repeat the core action once a week for at least 4 weeks: each visit costs about ${gas} in gas on ${chain} and takes around 10 minutes, and a weekly pattern reads as a real user.`,
    `Open ${p.name}'s points or rewards page every week, connect the same wallet you farmed with, and confirm the activity is recorded; reward windows are usually weekly, so a missed week can cost a whole week.`,
    `Check ${p.name}'s TVL and 7-day change every week: if TVL falls more than 20% in a week, or the team pauses deposits, withdraw the position within a day and wait for the numbers to steady.`,
    `If a token is announced, use only the official claim page linked by ${p.name} itself, claim inside the stated window (usually 30 to 90 days), and allow up to 7 days for any unstaking delay before the claim closes.`,
  ];
}

export function riskLine(p: SnapshotProtocol, age: number): string {
  const change = p.change_7d === null ? "unreported" : `${p.change_7d.toFixed(2)}%`;
  const track =
    age >= 365
      ? "a track record of over a year"
      : age >= 90
        ? "a track record of a few months"
        : "a short track record of under 90 days";
  return (
    `Risk: ${p.name} records no token, its TVL is ${money(p.tvl_usd)} and moved ${change} ` +
    `over 7 days, with ${track}. A short record and a fast TVL move both raise the chance ` +
    `the implied value overstates a launch, so size the position as money you can lose.`
  );
}

// --- Board -----------------------------------------------------------------

export function scoreBoard(snapshot: Snapshot): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const ranked = snapshot.protocols
    .filter(isPreToken)
    .map((p) => {
      const { implied, breakdown } = scoreProtocol(p, snapshot.as_of);
      const age = breakdown.age_days;
      return {
        protocol: p,
        implied,
        breakdown,
        age,
      };
    })
    .sort((a, b) => {
      if (b.implied !== a.implied) return b.implied - a.implied;
      return a.protocol.slug.localeCompare(b.protocol.slug);
    });
  return ranked.map((entry, index) => {
    const p = entry.protocol;
    return {
      slug: p.slug,
      name: p.name,
      rank: index + 1,
      implied_value_usd: entry.implied,
      farm_steps: farmSteps(p),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: entry.age,
      watchlist: watch.has(p.slug),
      risk: riskLine(p, entry.age),
      model: entry.breakdown,
    };
  });
}
