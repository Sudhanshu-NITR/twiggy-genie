import { config } from './config.js';
import { initDb } from './db/index.js';
import { createApp } from './http/app.js';
import { catalog } from './services/catalog.js';
import { startSimulator } from './services/orders.js';

initDb();
const cat = catalog();
startSimulator();
createApp().listen(config.port, () => {
  console.log(`Twiggy listening on :${config.port}  (${cat.restaurants.size} restaurants, ${cat.dishes.size} dishes)`);
  console.log(`  MCP endpoint  POST /mcp   test token  POST /api/eval/token`);
  console.log(`  Genie LLM     ${config.llm.provider === 'none' ? 'NOT CONFIGURED (set ANTHROPIC_API_KEY, or GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY)' : `${config.llm.provider} ${config.llm.model}`}`);
});
