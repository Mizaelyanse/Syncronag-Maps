// Avisa no celular do operador que chegou um serviço. Quem chama é quem programou, logo depois de salvar.
// Também leva os alertas de segurança para a equipe de suporte: esses, só a função `acessos` manda.
// O texto vai cifrado para o aparelho: o Google e a Apple só entregam.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const url = Deno.env.get('SUPABASE_URL')!, opts = { auth: { persistSession: false } };
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
webpush.setVapidDetails('https://mizaelyanse.github.io/Syncronag-Maps/', Deno.env.get('AVISO_PUBLICA')!, Deno.env.get('AVISO_PRIVADA')!);

async function enviar(aparelhos: webpush.PushSubscription[], mensagem: { titulo: string; texto: string; id: string }) {
  const texto = JSON.stringify(mensagem);
  const feitos: number[] = await Promise.all(aparelhos.map(async (x) => {
    try { await webpush.sendNotification(x, texto, { TTL: 86400, urgency: 'high', timeout: 8000 }); return 1; } catch (e) {
      const s = (e as { statusCode?: number }).statusCode;
      // o aparelho não existe mais, ou a pessoa desligou o aviso
      if (s === 404 || s === 410) await db.from('aparelhos_aviso').delete().eq('endereco', x.endpoint); else console.error('aviso', s);
      return 0;
    }
  }));
  return { enviados: feitos.reduce((n, x) => n + x, 0), aparelhos: feitos.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const { servico, servicos, alerta } = await req.json();
    if (alerta) {
      // só a função de acesso chama, com a chave que nunca sai do servidor
      if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) return say({ erro: 'pedido' }, 403);
      const { data, error } = await db.from('aparelhos_aviso').select('endereco,chave,segredo,perfis!inner(papel,ativo)').eq('perfis.papel', 'SUPORTE').eq('perfis.ativo', true);
      if (error) throw error;
      return say(await enviar(data.map((x) => ({ endpoint: x.endereco, keys: { p256dh: x.chave, auth: x.segredo } })), { titulo: String(alerta.titulo).slice(0, 80), texto: String(alerta.texto).slice(0, 240), id: crypto.randomUUID() }));
    }
    // um ou vários, como o cronograma da semana: cada pessoa recebe um aviso só
    if (Array.isArray(servicos)) {
      if (!servicos.length || servicos.length > 200 || servicos.some((x) => typeof x !== 'string' || !/^[0-9a-f-]{36}$/.test(x))) return say({ erro: 'pedido' }, 400);
      const quem = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...opts, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
      const { data: pode } = await quem.rpc('servicos_para_avisar', { p_ids: servicos });
      if (!pode?.length) return say({ enviados: 0 });
      const { data: lista, error } = await db.rpc('servicos_avisar', { p_ids: pode });
      if (error) throw error;
      const r = await Promise.all((lista as { id: string; titulo: string; texto: string; aparelhos: webpush.PushSubscription[] }[]).map((x) => enviar(x.aparelhos, { titulo: x.titulo, texto: x.texto, id: x.id })));
      return say({ enviados: r.reduce((n, x) => n + x.enviados, 0), aparelhos: r.reduce((n, x) => n + x.aparelhos, 0) });
    }
    // até a versão 1.41
    if (typeof servico !== 'string' || !/^[0-9a-f-]{36}$/.test(servico)) return say({ erro: 'pedido' }, 400);
    // com o acesso de quem pediu: o banco decide se pode
    const quem = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...opts, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: pode } = await quem.rpc('servico_pode_avisar', { p_id: servico });
    if (pode !== true) return say({ enviados: 0 });
    const { data: a, error } = await db.rpc('servico_avisar', { p_id: servico });
    if (error) throw error;
    if (!a) return say({ enviados: 0 });
    return say(await enviar(a.aparelhos, { titulo: 'Novo serviço', texto: `${a.talhao}: ${a.servico}${a.hoje ? '' : `, para ${a.dia.split('-').reverse().join('/')}`}`, id: servico }));
  } catch (e) { console.error(e); return say({ erro: 'falhou' }, 500); }
});
