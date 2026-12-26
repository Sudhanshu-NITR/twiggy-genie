import { fileURLToPath } from 'node:url';

// Load .env when present (local runs). Real environment variables always win.
try { process.loadEnvFile(); } catch { /* no .env file */ }
const env = process.env;
const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
const bool = (v: string | undefined, d: boolean) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

/** Resolve the LLM provider from whichever key is present. Claude goes through the Anthropic SDK; the rest share the OpenAI-compatible chat API. */
function resolveLlm() {
  // Default model ids and list prices (USD per 1M tokens) were checked against provider docs in Dec 2026; override with LLM_MODEL / LLM_PRICE_*.
  const presets: Array<{ key: string | undefined; baseUrl: string; model: string; name: string; in: number; out: number; prices?: Record<string, [number, number]> }> = [
    { name: 'anthropic', key: env.ANTHROPIC_API_KEY, baseUrl: '', model: 'claude-haiku-5-5', in: 0.1, out: 0.5,
      prices: { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'claude-fable-5-2': [8, 40] } },
    { name: 'custom', key: env.LLM_API_KEY, baseUrl: env.LLM_BASE_URL ?? 'https://api.groq.com/openai/v1', model: env.LLM_MODEL ?? 'openai/gpt-oss-120b', in: 0, out: 0 },
    { name: 'gemini', key: env.GEMINI_API_KEY, baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.6-flash', in: 0, out: 0 },
    { name: 'groq', key: env.GROQ_API_KEY, baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', in: 0.33, out: 0.71 },
    { name: 'openrouter', key: env.OPENROUTER_API_KEY, baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-oss-120b', in: 0, out: 0 },
    { name: 'openai', key: env.OPENAI_API_KEY, baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', in: 0, out: 0 },
  ];
  // LLM_PROVIDER picks one preset when several keys are set (e.g. LLM_PROVIDER=openrouter with a Gemini key also in .env).
  const p = env.LLM_PROVIDER ? presets.find((x) => x.name === env.LLM_PROVIDER && x.key) : presets.find((x) => x.key);
  const model = env.LLM_MODEL ?? p?.model ?? '';
  const known = p?.prices?.[model] ?? (env.LLM_MODEL ? undefined : [p?.in ?? 0, p?.out ?? 0]);
  const effort = env.LLM_EFFORT ?? 'low';
  return {
    provider: p?.name ?? 'none',
    apiKey: p?.key ?? '',
    baseUrl: (env.LLM_BASE_URL ?? p?.baseUrl ?? '').replace(/\/+$/, ''),
    model,
    /** Claude only: output_config.effort (low suits chat; raise it if the evals show headroom). */
    effort: (['low', 'medium', 'high', 'xhigh', 'max'].includes(effort) ? effort : 'low') as 'low' | 'medium' | 'high' | 'xhigh' | 'max',
    // USD per 1M tokens, used only for the cost column of the eval report.
    priceInPerM: num(env.LLM_PRICE_IN_PER_M, known?.[0] ?? 0),
    priceOutPerM: num(env.LLM_PRICE_OUT_PER_M, known?.[1] ?? 0),
  };
}

export const config = {
  port: num(env.PORT, 3000),
  dbPath: env.DB_PATH ?? 'twiggy.db',
  dataDir: fileURLToPath(new URL('../data/', import.meta.url)),
  webDir: fileURLToPath(new URL('../web/dist/', import.meta.url)),
  isProd: env.NODE_ENV === 'production',
  /** Only needed when a proxy hides the real host name; otherwise the address comes from the request. */
  publicUrl: (env.PUBLIC_URL ?? '').replace(/\/+$/, ''),

  /** A preview_order confirmation id is valid for this long. */
  confirmationTtlSeconds: num(env.CONFIRMATION_TTL_SECONDS, 600),
  /** Orders above this total need a second, explicit confirmation. */
  highValueThreshold: num(env.HIGH_VALUE_THRESHOLD, 2000),
  /** Real seconds per simulated minute of the order lifecycle (3 => a 40 minute order takes 2 minutes). */
  simSecondsPerMinute: num(env.SIM_SECONDS_PER_MINUTE, 3),
  /** Road minutes per straight-line km (1.3 detour factor at 26 km/h). */
  travelMinutesPerKm: num(env.TRAVEL_MINUTES_PER_KM, 3),
  sessionTtlDays: num(env.SESSION_TTL_DAYS, 30),
  evalTokenTtlHours: num(env.EVAL_TOKEN_TTL_HOURS, 72),
  maxQuantityPerLine: 50,
  /** The dataset only says "is_open: false must not take orders"; clock-based hours are opt-in so tests pass at any hour. */
  enforceOpenHours: bool(env.ENFORCE_OPEN_HOURS, false),
  llm: resolveLlm(),
};

export type Config = typeof config;
