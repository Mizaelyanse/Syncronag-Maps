# Syncronag Maps: como trabalhar aqui

- Responder em português, direto. Mudou a tela? Conferir com captura no Playwright, no tamanho do celular e no do computador (1324×617).
- Não usar emulador Android: é lento demais neste ambiente. O que for nativo é validado no celular do dono do projeto; dizer com clareza o que não foi testado.
- Publicar com `ferramentas/publicar.sh VERSÃO "novidade"...`, depois do commit. O aplicativo avisa sozinho quem já o tem instalado.
- O ao vivo do operador é a parte mais delicada: com a tela apagada o Android segura a internet da página, então o envio sai por `src/appHttp.ts`. `testes/campo.cjs` simula isso; não substitui o teste no celular de verdade.
- Antes de mudar algo, rodar `testes/tudo.sh`; mudou uma regra, mudar o teste junto. `publicar.sh` para se algum falhar.
- A chave de assinatura não está no repositório, que é público. Sem ela, pedir o arquivo ao dono. Nunca criar outra: quem já instalou não conseguiria atualizar.
- Banco: só acrescentar, em arquivo novo e numerado em `supabase/`. Há empresas reais usando. Testar com empresa temporária de prefixo `zz-` e apagar no fim.
- No celular, Editor, administrador e visitante usam `src/phone/PhoneHome.tsx`; o operador, `src/servico/OperatorHome.tsx`. O Mais usa a mesma lista do menu do computador: item novo entra em `menuItems` e aparece nos dois. Item com `desk` avisa que é melhor no computador e abre assim mesmo. `testes/celular.cjs` confere que nada sumiu.
- No celular o mapa abre limpo, sem folha, em todos os perfis: a lista e os números vêm pelo ícone de prancheta, com contador. Folha só por toque, com serviço aberto ou no ao vivo.
- Braçal: `servico_enviar` recebe 'inicio' ou 'pausa' no lugar da pintura e guarda quem faz em `servicos.fazendo`. Sem GPS, fora do ao vivo e da TV.
- No celular o Editor tem as mesmas ferramentas do computador, na bolinha laranja do meio. Todos os outros só consultam e navegam. Ferramenta nova precisa funcionar com toque.
- Laudos de solo de clientes nunca entram no repositório: os testes usam laudos inventados. Formato novo de laboratório: acrescentar um caso em `testes/unidade.ts`.
- Novo recurso opcional entra como plugin: `src/pluginCatalog.ts` e `supabase/functions/acessos`.
