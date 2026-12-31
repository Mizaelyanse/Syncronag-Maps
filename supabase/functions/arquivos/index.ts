// Faxina da área de arquivos: apaga o que nenhum laudo, anotação ou anexo aponta mais. Roda uma vez por dia, chamada pelo banco.
// Não recebe nada de quem chama: a lista vem pronta do banco, então chamar de fora só adianta a faxina.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  const { data, error } = await db.rpc('arquivos_sobras');
  if (error) { console.error(error); return new Response('erro', { status: 500 }); }
  const nomes = (data ?? []) as string[];
  if (nomes.length) { const r = await db.storage.from('arquivos').remove(nomes); if (r.error) { console.error(r.error); return new Response('erro', { status: 500 }); } }
  return new Response(JSON.stringify({ apagados: nomes.length }), { headers: { 'Content-Type': 'application/json' } });
});
