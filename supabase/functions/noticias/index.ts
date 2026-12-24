// Notícias públicas do agro para a faixa da TV. Só leitura, sem login e sem nenhum dado de cliente.
// Lê as páginas no máximo a cada duas horas, por mais TVs que perguntem.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { FONTES, ler } from './ler.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };

async function buscar() {
  // quem consegue marcar a hora é quem busca; os outros usam o que já está guardado
  const { data: vez } = await db.from('noticias_busca').update({ em: new Date().toISOString() }).eq('id', 1).lt('em', new Date(Date.now() - 2 * 36e5).toISOString()).select('id');
  if (!vez?.length) return;
  const listas = await Promise.all(FONTES.map(async ({ fonte, pagina }) => {
    try {
      const r = await fetch(pagina, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; leitor-de-noticias)' } });
      return r.ok ? ler(await r.text(), fonte) : [];
    } catch (e) { console.error(fonte, e); return []; }
  }));
  const novas = listas.flat();
  if (novas.length) await db.from('noticias').upsert(novas, { onConflict: 'link' });
  await db.from('noticias').delete().lt('data', new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    await buscar();
    const { data, error } = await db.from('noticias').select('titulo,fonte,data').order('data', { ascending: false }).order('link').limit(60);
    if (error) throw error;
    return new Response(JSON.stringify(data), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' } });
  } catch (e) {
    console.error(e);
    return new Response('[]', { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
});
