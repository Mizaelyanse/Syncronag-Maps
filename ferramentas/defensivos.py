#!/usr/bin/env python3
"""A lista de defensivos do Ministério da Agricultura (Agrofit, dados abertos, CC BY), enxuta, pronta para o banco.
Baixe antes, compactado (11 MB; aberto são 400 MB):
  curl -sS --compressed -A "Mozilla/5.0" -o agrofit.csv https://dados.agricultura.gov.br/dataset/6c913699-e82e-4da3-a0a1-fb6c431e367f/resource/d30b30d7-e256-484e-9ab8-cd40974e1238/download/agrofitprodutosformulados.csv
Uso: python3 -I ferramentas/defensivos.py agrofit.csv saida.json"""
import csv, json, re, sys, unicodedata
csv.field_size_limit(10 ** 9)
plain = lambda t: re.sub(r'\s+', ' ', ''.join(c for c in unicodedata.normalize('NFD', t.lower()) if not unicodedata.combining(c))).strip()
clean = lambda t: re.sub(r'\s+', ' ', (t or '').replace('\x96', '-')).strip(' ;')
def ingredient(t):
    """'glifosato-sal de potássio (glicina substituída) (588 g/L)' vira 'glifosato-sal de potássio 588 g/L'."""
    out = []
    for p in clean(t).split(' + '):
        dose = re.search(r'\(([\d.,]+ [^()]*)\)\s*$', p)
        out.append((p.split(' (')[0] + (' ' + dose.group(1).replace('.', ',') if dose else '')).strip())
    return re.sub(r'(?<!\d),(?=\d)', '0,', ' + '.join(out))[:300]
rows, coffee = {}, set()
with open(sys.argv[1], encoding='utf-8', errors='replace', newline='') as f:
    for r in csv.DictReader(f, delimiter=';'):
        k = clean(r['NR_REGISTRO'])
        if not k or clean(r['SITUACAO']).upper() != 'TRUE': continue
        rows[k] = r
        if re.match(r'caf[eé]|todas as culturas', clean(r['CULTURA']), re.I): coffee.add(k)
out = []
for k, r in sorted(rows.items()):
    marca, ing, classe = clean(r['MARCA_COMERCIAL'])[:200], ingredient(r['INGREDIENTE_ATIVO']), clean(r['CLASSE'])[:120]
    tox = re.sub(r'^(Categoria \d)\s*-?\s*.*', r'\1', re.sub(r'^(N[aã]o [Cc]lassificado).*', r'\1', clean(r['CLASSE_TOXICOLOGICA'])))[:60]
    out.append({'registro': k, 'marca': marca, 'ingrediente': ing, 'classe': classe, 'toxicidade': tox, 'cafe': k in coffee, 'busca': plain(f'{marca} {ing} {classe} {k}')[:700]})
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(out), 'produtos,', len(coffee), 'servem para café')
