// Consulta pela API de administração do Supabase. O acesso vem do ambiente, nunca daqui.
import { readFileSync } from 'node:fs';
const url = readFileSync(new URL('../.env.production', import.meta.url), 'utf8').match(/^VITE_SUPABASE_URL=\W*https:\/\/([^.]+)/m)[1];
export async function sql(query) {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://api.supabase.com/v1/projects/${url}/database/query`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) }), t = await r.text();
    if (r.ok) return JSON.parse(t);
    if (r.status < 500 || i === 5) throw new Error(`${r.status} ${t.slice(0, 400)}`);
    await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
  }
}
