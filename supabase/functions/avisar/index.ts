// Avisa no celular do operador que chegou um serviço. Quem chama é quem programou, logo depois de salvar.
// O texto vai cifrado para o aparelho: o Google e a Apple só entregam.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const url = Deno.env.get('SUPABASE_URL')!, opts = { auth: { persistSession: false } };
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
webpush.setVapidDetails('https://mizaelyanse.github.io/Syncronag-Maps/', Deno.env.get('AVISO_PUBLICA')!, Deno.env.get('AVISO_PRIVADA')!);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const { servico } = await req.json();
    if (typeof servico !== 'string' || !/^[0-9a-f-]{36}$/.test(servico)) return say({ erro: 'pedido' }, 400);
    // com o acesso de quem pediu: o banco decide se pode
    const quem = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...opts, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: pode } = await quem.rpc('servico_pode_avisar', { p_id: servico });
    if (pode !== true) return say({ enviados: 0 });
    const { data: a, error } = await db.rpc('servico_avisar', { p_id: servico });
    if (error) throw error;
    if (!a) return say({ enviados: 0 });
    const texto = JSON.stringify({ titulo: 'Novo serviço', texto: `${a.talhao}: ${a.servico}${a.hoje ? '' : `, para ${a.dia.split('-').reverse().join('/')}`}`, id: servico });
    const feitos = await Promise.all(a.aparelhos.map(async (x: webpush.PushSubscription) => {
      try { await webpush.sendNotification(x, texto, { TTL: 86400, urgency: 'high', timeout: 8000 }); return 1; } catch (e) {
        const s = (e as { statusCode?: number }).statusCode;
        // o aparelho não existe mais, ou a pessoa desligou o aviso
        if (s === 404 || s === 410) await db.from('aparelhos_aviso').delete().eq('endereco', x.endpoint); else console.error('aviso', s);
        return 0;
      }
    }));
    return say({ enviados: feitos.reduce((n: number, x: number) => n + x, 0), aparelhos: feitos.length });
  } catch (e) { console.error(e); return say({ erro: 'falhou' }, 500); }
});
