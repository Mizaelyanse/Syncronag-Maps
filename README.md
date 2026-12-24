# Syncronag Maps

**[Baixar o aplicativo Android (APK)](https://mizaelyanse.github.io/Syncronag-Maps/syncronag-maps.apk)** · **[Abrir no computador](https://mizaelyanse.github.io/Syncronag-Maps/)**

Mapa da fazenda com talhões numerados e coloridos por cultura, sobre imagem de satélite.

- **Desktop:** desenha, edita e divide talhões, preenche a ficha por safra, importa KML/GeoJSON, exporta KML e backup.
- **Celular:** consulta e navegação.

## Acessos

Entrada com empresa, usuário e senha. O nome da empresa vale com ou sem acento e maiúsculas.

| Papel | O que faz |
|---|---|
| Suporte | Libera, bloqueia, exclui e restaura empresas, envia notificações, consulta e exporta a auditoria, cria administradores, gera senha nova |
| Administrador | Desenha os mapas, preenche as fichas, libera técnicos e visitantes da própria empresa |
| Técnico / visitante | Só consulta e navega |

As permissões são aplicadas no banco (`supabase/schema.sql` e `supabase/002_pastas_auditoria_avisos.sql` e `supabase/003_aceite_termos.sql`, nesta ordem) e na função `supabase/functions/acessos`, não só na tela.
Os dados ficam no aparelho e sincronizam com a empresa. Se dois administradores alterarem o mesmo item sem internet, vale o último envio.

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

Imagens de satélite: Esri World Imagery. Conferir a licença antes do uso comercial.

## Android

O aplicativo usa o mesmo código, para consulta e navegação (`src/native.ts`). A única criação permitida é gravar o trajeto andando, e só para o administrador (`src/recorder.ts`). A gravação continua com a tela apagada por meio do plugin `@capacitor-community/background-geolocation`, que exige `useLegacyBridge` em `capacitor.config.json`.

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
