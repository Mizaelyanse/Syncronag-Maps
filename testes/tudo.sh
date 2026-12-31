#!/usr/bin/env bash
# Tudo o que precisa passar antes de publicar. As seis baterias rodam ao mesmo tempo.
# SEM_SERVIDOR=1 pula a que cria empresas "zz-" no servidor de verdade.
set -uo pipefail; cd "$(dirname "$0")/.."
# duas baterias juntas apagam as empresas de teste uma da outra
exec 9>/tmp/syncronag-testes.trava; flock -n 9 || { echo "testes: já há uma bateria rodando. Espere acabar. NÃO publicar"; exit 1; }
export NODE_USE_ENV_PROXY=1 NODE_NO_WARNINGS=1
# erro de escrita em um teste aparece já, e não no fim
for F in testes/*.cjs testes/*.mjs; do node --check "$F" || { echo "testes: NÃO publicar"; exit 1; }; done
testes/unidade.sh & U=$!
node testes/telas.cjs dist & T=$!
node testes/campo.cjs dist & C=$!
node testes/celular.cjs dist & M=$!
# a cópia e a volta vêm depois do servidor: as duas limpam as empresas de teste
S=""; [ -n "${SEM_SERVIDOR:-}" ] || { { node testes/servidor.mjs; X1=$?; node testes/volta.mjs || X1=1; node testes/arquivos.mjs || X1=1; node testes/limites.mjs || X1=1; exit $X1; } & S=$!; }
# a maior espera a do campo, que mede tempo: juntas, faltava máquina
wait "$C"; X=$?; node testes/mesa.cjs dist & D=$!
R=$X; for P in $U $T $M $D $S; do wait "$P" || R=1; done
[ $R = 0 ] && echo "testes: tudo certo" || echo "testes: NÃO publicar"
exit $R
