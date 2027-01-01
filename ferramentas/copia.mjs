// Cópia completa do banco em um arquivo com senha, para guardar fora do servidor, e o ensaio de volta.
//   COPIA_SENHA=... node ferramentas/copia.mjs copiar pasta
//   COPIA_SENHA=... node ferramentas/copia.mjs conferir arquivo.copia "postgres://..."   (só um banco local e vazio)
// Não leva senhas de acesso nem o segredo do código no celular: depois de uma volta, cada pessoa cria a senha de novo.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';

const [, , modo, alvo, banco] = process.argv, senha = process.env.COPIA_SENHA ?? '';
if (senha.length < 16) throw new Error('COPIA_SENHA precisa de pelo menos 16 letras');
const chave = (sal) => scryptSync(senha, sal, 32, { N: 2 ** 16, r: 8, p: 1, maxmem: 2 ** 28 });
const MARCA = Buffer.from('SYNCRONAG1');
const id = (s) => `"${s.replaceAll('"', '""')}"`, txt = (s) => `'${s.replaceAll("'", "''")}'`;

if (modo === 'copiar') {
  const { sql } = await import('./sql.mjs');
  const tabelas = (await sql("select c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1")).map((r) => r.t);
  // uma consulta só: tudo do mesmo instante. Em grupos, porque o banco aceita até 100 argumentos por função
  const grupos = Array.from({ length: Math.ceil(tabelas.length / 40) }, (_, k) => tabelas.slice(k * 40, k * 40 + 40));
  const [{ v }] = await sql(`select ${grupos.map((g) => `jsonb_build_object(${g.map((t) => `${txt(t)}, (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.${id(t)} x)`).join(', ')})`).join(' || ')} v`);
  if (Object.keys(v).length !== tabelas.length) throw new Error('faltou tabela na cópia');
  const colunas = await sql("select c.relname t, a.attname c, format_type(a.atttypid, a.atttypmod) y, a.attnotnull n, pg_get_expr(d.adbin, d.adrelid) p, a.attidentity i, a.attgenerated g from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by 1, a.attnum");
  const estrutura = {
    colunas,
    regras: await sql("select conrelid::regclass::text t, conname n, contype k, pg_get_constraintdef(oid) d from pg_constraint where connamespace = 'public'::regnamespace and conrelid <> 0 order by 1, 2"),
    indices: await sql("select indexdef d from pg_indexes where schemaname = 'public' order by 1"),
    funcoes: await sql("select p.proname n, pg_get_functiondef(p.oid) d, p.proacl::text a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' order by 1"),
    gatilhos: await sql("select tgrelid::regclass::text t, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace) order by 1, 2"),
    politicas: await sql("select tablename t, policyname n, permissive, roles::text r, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2"),
    permissoes: await sql("select relname t, relacl::text a, relrowsecurity s from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1"),
    agenda: await sql('select jobname, schedule, command from cron.job order by 1'),
  };
  const contas = await sql('select id, email, created_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data from auth.users order by created_at');
  const quando = new Date().toISOString(), corpo = Buffer.from(JSON.stringify({ quando, dados: v, estrutura, contas }));
  const sal = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', chave(sal), iv), dentro = Buffer.concat([c.update(gzipSync(corpo, { level: 9 })), c.final()]);
  mkdirSync(alvo, { recursive: true });
  const nome = `${alvo}/Syncronag-copia-${quando.slice(0, 10)}.copia`;
  writeFileSync(nome, Buffer.concat([MARCA, sal, iv, c.getAuthTag(), dentro]));
  console.log(nome, tabelas.length, 'tabelas,', Object.values(v).reduce((n, l) => n + l.length, 0), 'linhas,', contas.length, 'contas');
} else if (modo === 'conferir') {
  if (!/^postgres:\/\/[^/]*(localhost|127\.0\.0\.1)/.test(banco ?? '')) throw new Error('o ensaio só roda em um banco local');
  const b = readFileSync(alvo); let p = MARCA.length;
  if (!b.subarray(0, p).equals(MARCA)) throw new Error('não é uma cópia do Syncronag');
  const parte = (n) => b.subarray(p, (p += n)), sal = parte(16), iv = parte(12), selo = parte(16), d = createDecipheriv('aes-256-gcm', chave(sal), iv);
  d.setAuthTag(selo);
  const { quando, dados, estrutura: e } = JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(p)), d.final()])));
  const roda = (s, ...a) => execFileSync('psql', [banco, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-At', ...a], { input: s, maxBuffer: 2 ** 28 }).toString().trim();
  let s = 'create extension if not exists pgcrypto; create extension if not exists "uuid-ossp";\n';
  for (const t of Object.keys(dados)) s += `create table public.${id(t)} (${e.colunas.filter((c) => c.t === t).map((c) => `${id(c.c)} ${c.y}`).join(', ')});\n`;
  roda(s);
  let certo = 0; const falhas = [];
  for (const [t, linhas] of Object.entries(dados)) {
    roda(`insert into public.${id(t)} select * from jsonb_populate_recordset(null::public.${id(t)}, ${txt(JSON.stringify(linhas))}::jsonb);`);
    // pelo valor, e não pelo texto: 5 e 5.00 são o mesmo número
    const la = `select x from jsonb_array_elements(${txt(JSON.stringify(linhas))}::jsonb) x`, aqui = `select to_jsonb(y) x from public.${id(t)} y`;
    const [n, faltam, sobram] = roda(`select (select count(*) from public.${id(t)}), (select count(*) from (${la} except all ${aqui}) a), (select count(*) from (${aqui} except all ${la}) b)`).split('|').map(Number);
    n === linhas.length && !faltam && !sobram ? certo++ : falhas.push(`${t}: ${n} de ${linhas.length}, ${faltam} diferentes`);
  }
  // chaves e regras só entram se os dados as respeitarem
  const regras = e.regras.filter((r) => r.k === 'p' || r.k === 'u').concat(e.regras.filter((r) => r.k === 'f' && !/REFERENCES auth\./.test(r.d)));
  for (const r of regras) { try { roda(`alter table ${r.t.includes('.') ? r.t : `public.${r.t}`} add constraint ${id(r.n)} ${r.d};`); } catch (x) { falhas.push(`${r.t}.${r.n}: ${String(x.stderr ?? x).slice(0, 160)}`); } }
  console.log(`cópia de ${quando}: ${certo} de ${Object.keys(dados).length} tabelas iguais, ${regras.length} chaves conferidas`, falhas.length ? falhas : 'sem falhas');
  process.exit(falhas.length ? 1 : 0);
} else throw new Error('use copiar ou conferir');
