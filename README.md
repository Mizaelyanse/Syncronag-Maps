# Syncronag Maps

Mapa da fazenda com talhões numerados e coloridos por cultura, sobre imagem de satélite.

- **Desktop:** desenha, edita e divide talhões, preenche a ficha por safra, importa KML/GeoJSON, exporta KML e backup.
- **Celular:** consulta e navegação.

Protótipo: os dados ficam salvos só no navegador em que foram criados. Login e sincronização ainda não existem.

## Rodar

```bash
npm install
npm run dev
```

`npm run build` gera a versão estática em `dist/`, publicada na branch `gh-pages`.

## Código

- `src/types.ts`: modelo de dados. A cultura pertence ao par talhão + safra.
- `src/store.ts`: salvamento local, desfazer e refazer.
- `src/geo.ts`: área, divisão, KML e GeoJSON.
- `src/MapView.tsx`: mapa (MapLibre) e desenho (Terra Draw).
- `src/App.tsx`, `src/FieldForm.tsx`: interface.

Imagens de satélite: Esri World Imagery. Conferir a licença antes do uso comercial.
