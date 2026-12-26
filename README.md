# Syncronag Maps

**[Baixar o aplicativo Android (APK)](https://mizaelyanse.github.io/Syncronag-Maps/syncronag-maps.apk)** · **[Abrir no computador](https://mizaelyanse.github.io/Syncronag-Maps/)**

Mapa da fazenda com talhões numerados e coloridos por cultura, sobre imagem de satélite. Visitante, operador e técnico veem sempre o fundo branco (`plain` em `src/MapView.tsx`), sem baixar imagem da Esri.

- **Desktop:** desenha, edita e divide talhões, preenche a ficha por safra, importa KML/GeoJSON, exporta KML e backup.
- **Celular:** consulta e navegação para todos; o Editor também desenha e cadastra, pelo botão Editar mapa.

## Acessos

Entrada com empresa, usuário e senha. O nome da empresa vale com ou sem acento e maiúsculas.

| Função | O que faz |
|---|---|
| Suporte | Cadastra empresas e pessoas, responde pedidos, envia notificações, libera plugins, emite auditoria com selo, bloqueia e exclui |
| Administrador e TI | Cuidam das pessoas (criam, bloqueiam e excluem editores e visitantes), pedem plugins, selos e a exclusão da empresa, veem e exportam os mapas. Não editam mapas |
| Editor | Desenha e altera mapas, trajetos, cadastros e o que vier dos plugins liberados |
| Operador | Consulta e navega |
| Visitante | Consulta e navega por até 72 horas, sem menu nem senha. Técnico é o mesmo, mantido para quem já tinha |
| Operador | Reservado. Aparece desligado na lista |

No banco, `papel` é o poder (`SUPORTE`, `ADM`, `EDITOR`, `TECNICO`) e `funcao` é o nome (`ADM` ou `TI`; `TECNICO` ou `VISITANTE`). Regra de acesso usa `papel`; tela e auditoria mostram `funcao`.

Quem grava nos mapas é decidido por `pode_editar()`, no banco. Empresas anteriores ao Editor têm `adm_edita`: o ADM segue editando até o primeiro Editor ser criado.

Excluir uma pessoa ou empresa corta o acesso na hora e apaga os dados 30 dias depois (`limpar_exclusoes`, todo dia pelo `pg_cron`). O suporte pode ativar o código no celular (qualquer aplicativo autenticador). A exigência fica no banco e na função `acessos`: sem o código, a senha sozinha não dá acesso a nada. Quem perde o celular entra com um código reserva.

A entrada passa pela função `acessos`, que conta as senhas erradas: no 5º erro espera, no 10º trava até alguém liberar (o suporte só espera). Por trás, cada conta usa um e-mail interno aleatório, trocado na primeira entrada pela 1.11 ou mais nova.

**Safras:** talhões, áreas, locais e trajeto são da fazenda e valem para todas. Por safra só muda o que está plantado, e a cultura perene segue sozinha para as próximas (`src/planting.ts`). Leia sempre por `plantingAt`, nunca direto de `plantings`.

**Fundo do mapa:** cada aparelho escolhe entre satélite e branco (`Ground`, em `src/MapView.tsx`). No branco nenhuma imagem da Esri é baixada; ao desenhar, o satélite volta sozinho.

**Análise de solo** (`src/solo/`) é o único plugin do administrador. O PDF do laudo é lido no aparelho (`parse.ts`, que não depende do laboratório) e interpretado com as faixas do Sistema IAC (`interpret.ts`). Nenhuma amostra é salva sem um talhão. O laudo e o PDF (`solo_laudos`, `solo_arquivos`) só o administrador lê; o resultado (`solo_amostras`) aparece para a empresa na ficha do talhão.

**TV com navegador antigo** (`public/compat.js`, `src/tv/antiga.tsx`, `vite.tv.config.ts`): quando o sistema dá erro antes de começar, `compat.js` carrega `dist/antiga`, uma versão só da tela da TV, conferida do Chrome 69 em diante. Fora da TV, aparece um aviso em vez da tela branca. Quem tem navegador atual não baixa nada disso. Mudou `src/tv` ou `MapView`? Conferir também num Chromium antigo.

**Notícias da TV** (função `noticias`): lê Conab e Ministério da Agricultura no máximo a cada duas horas. Só fontes com licença que permita uso comercial, título sem alteração e fonte à vista; a Agência Brasil não serve, porque pede autorização para uso comercial. A TV escolhe em `pickNews` o que interessa às culturas da fazenda.

**Talhão por safra** (`src/presence.ts`): o contorno é um só, e `fora` em `plantings` diz em quais safras o talhão não está. Vale a última marca até a safra aberta, como a cultura perene. Ler sempre por `isHere`; desativar, desenhar, dividir e excluir safra passam por ali para não mexer no passado.

**Ordem de serviço e Estoque** (`src/os/`, `023_ordens_estoque.sql`): dois plugins ativados sempre juntos (`PAR` em `acessos`). ADM e Editor cadastram e lançam o que veio do papel; operador só vê; salário (`ordens_salarios`) e custo (`ordens_custos`) só o ADM recebe do servidor. Toda ordem passa por `ordem_salvar`, que numera, baixa o estoque pelo custo médio e calcula o custo de uma vez. Saldo só muda por `estoque_mover` ou por ordem. O Editor informa salário por `salario_informar`, sem ler. Litros abaixo do calculado ou do que constava, exclusão de ordem, baixa à mão no estoque e consumo ou horímetro diminuído entram na auditoria com tipo `sinalizado`; a tela avisa antes (`flags`), mas quem decide é o servidor. Custo vazio quer dizer que falta um valor, e não zero. `solo_tratos` ficou parada. Análises e ordens têm `safra` e aparecem só na safra delas (`seasonOf`). O operador não tem menu, só a conta dele: `src/os/Operator.tsx`.

A ordem tem duas etapas (`035_ordem_em_duas_etapas.sql`): abre com data e horímetro iniciais e fecha em `ordem_fechar`, com os finais. As horas saem do horímetro. Fechar encerra a pintura ligada a ela.

**Aviso de serviço novo** (`src/servico/alerts.tsx`, `public/sw.js`, função `avisar`): Web Push no navegador. As chaves ficam nos segredos `AVISO_PUBLICA` e `AVISO_PRIVADA`. No APK só toca com o aplicativo aberto; fechado, depende do Firebase, que ainda não foi configurado.

**TV da fazenda** (`src/tv/`, endereço `?tv`): a TV recebe um código e um segredo (`tv_pedir`), o administrador aprova (`tv_ligar`) e ela pergunta a cada 10 segundos o que mudou (`tv_dados`, que responde só "igual" quando nada mudou). O banco guarda apenas o resumo do segredo, e a chave só lê.

**Termos:** só o administrador aceita, uma vez, no primeiro acesso (`perfis.aceitou_em`). Mudar o texto não pede aceite de novo.

Cada empresa tem no máximo 2 administradores, 2 editores, 80 operadores e 4 visitantes ao mesmo tempo. O visitante entra só com a empresa e um número de 8 dígitos (`entrar_visita`), que vale até 72 horas (`perfis.vence_em`); depois o acesso é cortado no banco e apagado. A regra fica no banco (`perfis_limite`), e `LIMIT` em `src/NewUser.tsx` só avisa antes.

Quem esquece a senha pede um acesso novo na tela de entrada. O pedido (`recuperacoes`) cai na caixa do suporte, que confere quem é e gera a senha: nada muda sozinho, e a resposta não revela se a empresa ou a pessoa existem.

Toda madrugada `rotina_diaria` guarda os mapas que mudaram, por 14 dias. O suporte volta uma cópia na pasta da empresa, aba Cópias. Isso cobre erro humano; não substitui a cópia do próprio Supabase.

O trajeto mudado em dois aparelhos é juntado por `src/mergeRoute.ts`, e a fazenda só é gravada se ainda for a que foi lida.

O selo de auditoria é conferido em `?selo=CÓDIGO`, sem login.

As permissões são aplicadas no banco (`supabase/schema.sql` e `002_pastas_auditoria_avisos.sql`, `003_aceite_termos.sql`, `004_plugins.sql`, `005_funcoes_pedidos_selo.sql`, `006_agendamento.sql`, `007_codigo_celular.sql`, `008_logo_uso.sql`, `009_seguranca.sql`, `010_financeiro.sql`, `011_agendamento.sql`, `012_editor.sql`, `013_recuperar_acesso.sql`, `014_limites.sql`, `015_solo.sql`, `016_tv.sql`, `017_aceite_unico.sql`, `018_visitante_operador.sql`, `019_enviar_auditoria.sql`, `020_tratos.sql`, `021_ordens_servico.sql`, `022_por_safra.sql`, `023_ordens_estoque.sql`, `024_sinalizar.sql`, `025_noticias.sql`, `026_excluir_empresa.sql`, `027_auditoria_geral.sql`, `028_satelite.sql`, `029_satelite_atual.sql`, `030_servicos.sql`, `031_empresa_nova.sql`, `032_operador_so_para.sql`, `033_ordem_com_pintura.sql`, `034_tv_ao_vivo.sql`, `035_ordem_em_duas_etapas.sql`, `036_interessados_e_teste.sql`, `037_agendar_testes.sql`, `038_comecou_antes.sql`, `039_painel_do_adm.sql`, `040_toda_ordem_vai.sql`, `041_toneis.sql`, `042_recado.sql`, `043_toneis_do_editor.sql`, `044_plugin_toneis.sql`, `045_fechar_antes_do_dia.sql`, `046_cronograma_e_bracal.sql`, `047_operador_pede.sql`, `048_diesel_em_litros.sql`, `049_custo_do_diesel.sql`, `050_relatorio_com_chave.sql`, `051_para_onde_foi.sql`, `052_pecuaria.sql`, `053_operador_da_entrada.sql` e `054_giro_e_cultura.sql`, nesta ordem) e na função `supabase/functions/acessos`, não só na tela.
Os dados ficam no aparelho e sincronizam com a empresa. Se dois administradores alterarem o mesmo item sem internet, vale o último envio.

## Plugins

O administrador pede em **menu, Plugins**; o suporte libera na pasta da empresa. O catálogo fica em `src/pluginCatalog.ts` e os códigos se repetem em `supabase/functions/acessos`.

| Plugin | Onde | O que faz |
|---|---|---|
| Rotas (`trajeto`) | Computador e Android | Desenhar, importar e apagar o trajeto; gravar andando no aplicativo |
| Locais e áreas especiais (`locais`) | Computador | Marcar pontos e delimitar APP, mata, represa e outras áreas (`src/placeTypes.ts`, `src/Places.tsx`) |

No celular as ferramentas ficam em Editar mapa (`src/EditSheet.tsx`), e o toque é tratado em `src/sketch.ts`. O que os plugins criam fica em `maps_plugin_items`, separado de `maps_items`, porque versões antigas do aplicativo não conhecem esses tipos.

## Rodar

```bash
npm install
npm run dev
```

`npm run build` gera a versão estática em `dist/`, publicada na branch `gh-pages`.

## Código

- `src/types.ts`: modelo de dados. A cultura pertence ao par talhão + safra.
- `src/store.ts`: salvamento local, desfazer, refazer e sincronização.
- `src/session.ts`: login e papel. `src/Access.tsx`: telas de entrada, suporte e usuários.
- `src/items.ts`, `src/cloud.ts`: sincronização.
- `src/geo.ts`: área, divisão, KML e GeoJSON.
- `src/MapView.tsx`: mapa (MapLibre). `src/sketch.ts`: desenho, salvo só pelo botão.
- `src/route.ts`: trajeto (rede única por fazenda, sem cruzamentos) e navegação por ele.
- `src/Support.tsx`, `src/Audit.tsx`, `src/Notices.tsx`: pastas das empresas, auditoria e notificações.
- `src/App.tsx`, `src/FieldForm.tsx`: interface.

- `src/servico`: acompanhamento de serviço. `stroke.ts` guarda e desenha as pinceladas, `paint.ts` mede a porcentagem em quadradinhos, `run.ts` decide quando a pessoa entrou, saiu ou esqueceu, `store.ts` executa e recebe ao vivo.

Para publicar site e APK juntos: `ferramentas/publicar.sh 1.9.0 "Novidade"`.

Imagens de satélite: Esri, ArcGIS Location Platform, com chave própria guardada no banco (`028_satelite.sql`) e trocada pelo suporte em Chave do satélite. Sem chave, o mapa abre com fundo claro.

Fundo da tela de entrada (`src/fundo-largo.webp` e `src/fundo-alto.webp`): foto do INPE, satélite CBERS-4A/WPM, 24/07/2025, licença CC BY 4.0, com cores corrigidas e talhões desenhados por cima. O crédito na tela é obrigação da licença.

## Android

O aplicativo usa o mesmo código (`src/native.ts`). Só ele grava o trajeto andando, e só para quem edita (`src/recorder.ts`). A gravação continua com a tela apagada por meio do plugin `@capacitor-community/background-geolocation`, que exige `useLegacyBridge` em `capacitor.config.json`.

```bash
npm run build && npx cap sync android
cd android && SYNCRONAG_CHAVE=/caminho/chave.properties ./gradlew assembleRelease
```

A chave de assinatura (`syncronag-maps.jks` e `chave.properties`) **não fica no repositório**. Sem ela não é possível atualizar o aplicativo já instalado.
A cada versão nova, aumente `versionCode` e `versionName` em `android/app/build.gradle` e `version` em `package.json`.

O APK é publicado na branch `gh-pages` como `syncronag-maps.apk`, endereço fixo para os clientes. Não o coloque em `public/`: ele entraria dentro do próprio aplicativo.

O aplicativo se atualiza por dentro: lê `versao.json` do site (versão, nome do APK, SHA-256 e novidades), baixa, confere e abre o instalador (`src/Update.tsx` e `Atualizador.java`). Cada publicação precisa do `versao.json` completo e do APK com o nome da versão, além de `syncronag-maps.apk`. Tirar tudo isso, com a permissão `REQUEST_INSTALL_PACKAGES`, ao publicar na Play Store.

## Logo

Em `logo/`: SVG e PNG de 4096 px, com fundo escuro e transparente. `node logo/gerar.cjs` refaz tudo, inclusive os ícones do Android.

**Página de vendas** (`site/`): separada do sistema, ainda sem endereço próprio. Vai para `syncronag.com.br`, e o sistema para `app.syncronag.com.br`. O formulário grava em `interessados` pela ação `pedir_acesso`, sem ler nada. O suporte responde no início. `empresas.teste_ate` é o último dia do teste: `encerrar_testes` confere de hora em hora e bloqueia.

**Painel do administrador** (`src/painel/`): quem é ADM só assiste. Mapa em fundo branco, silos por cultura, faixa com a auditoria ao vivo e a pergunta de ver a operação quando alguém começa. Em empresa antiga sem Editor (`adm_edita`), o ADM continua com a tela completa. O Editor, até 4 por empresa, faz o resto, inclusive laudo, TV e pedido de plugin. As entradas de colheita ficam em `colheitas`; o silo sobe pela área colhida (`silos.ts`). TI não se cria mais.

Os silos e tonéis são do Editor (`toneis`); o ADM só vê, e sem nenhum a parte não aparece. Diesel em litros, o resto em quilos: `tonel_movimentos` guarda o que entra e sai, e `tonel_soma` mantém os totais. É um plugin (`toneis`).

Ordem com `missao` e sem `enviada_em` está guardada no cronograma; `ordens_enviar` manda várias de uma vez. Braçal (`bracal`) aceita equipe e lugar fora dos talhões (`campo = 'local'`), sem GPS. Ordem fechada só é apagada pelo ADM, a pedido do Editor (`exclusao`).

Custo do diesel: a entrada tem preço (`tonel_custos.preco`), `tonel_custeia` mantém o preço médio (`tonel_precos`), e cada saída vale litros vezes esse preço, na frota escolhida. O operador não recebe preço.

O logo sai de `logo/pecas.json`: `node logo/gerar.cjs` refaz os ícones do site, do Android e os arquivos da pasta `logo/`. No sistema ele é `src/Brand.tsx`.
