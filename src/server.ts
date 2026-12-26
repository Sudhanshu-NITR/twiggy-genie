import { config } from './config.js';
import { db, initDb } from './db/index.js';
import { createApp } from './http/app.js';
import { ensureDemoAccounts } from './services/auth.js';
import { catalog } from './services/catalog.js';
import { startSimulator } from './services/orders.js';
import { warmWeather } from './services/weather.js';

initDb();
if (process.env.DEMO_ACCOUNTS !== 'off') ensureDemoAccounts();
const cat = catalog();
startSimulator();
warmWeather();
const server = createApp().listen(config.port, () => {
  console.log(`Twiggy listening on :${config.port}  (${cat.restaurants.size} restaurants, ${cat.dishes.size} dishes)`);
  console.log(`  MCP endpoint  POST /mcp   test token  POST /api/eval/token`);
  console.log(`  Genie LLM     ${config.llm.provider === 'none' ? 'NOT CONFIGURED (set ANTHROPIC_API_KEY, or GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY)' : `${config.llm.provider} ${config.llm.model}`}`);
});

// A container stop (or Litestream forwarding one) sends SIGTERM. As PID 1, Node would ignore it without a handler.
// Close the database so the last writes are checkpointed, then exit; open SSE streams would keep close() waiting.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, () => {
    server.close();
    try { db().close(); } catch { /* already closed */ }
    process.exit(0);
  });
}
