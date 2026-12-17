#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != "Linux" ]]; then
  printf '%s\n' 'Ejecuta este archivo en Ubuntu, dentro de la copia de pruebas del proyecto.' >&2
  exit 1
fi
for tool in node openssl; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'Falta instalar %s.\n' "$tool" >&2
    exit 1
  fi
done
node -e 'if(Number(process.versions.node.split(".")[0])<24){console.error("Se requiere Node.js 24 o superior");process.exit(1)}'
if [[ ! -x /usr/bin/time ]]; then
  printf '%s\n' 'Instala el medidor de recursos: sudo apt install time' >&2
  exit 1
fi
if [[ ! -d node_modules ]]; then
  printf '%s\n' 'Primero ejecuta npm ci en esta copia del proyecto.' >&2
  exit 1
fi

result="resultados-ubuntu/$(date +%Y%m%d-%H%M%S)-$$"
mkdir -p "$result"
{
  date --iso-8601=seconds
  uname -a
  node --version
  npm --version
  openssl version
  if command -v lscpu >/dev/null 2>&1; then lscpu; fi
  free -h
} > "$result/equipo.txt"

failed=0
printf '%s\n' 'RNF-03: tres ejecuciones; cada una mide 100 búsquedas y 30 cobros HTTP.'
for run in 1 2 3; do
  printf '\nEjecución %s de 3\n' "$run"
  marker="$result/inicio-$run"
  touch "$marker"
  if /usr/bin/time -v -o "$result/recursos-$run.txt" \
      node --test --test-reporter=spec tests/async-architecture.test.js \
      2>&1 | tee "$result/ejecucion-$run.log"; then
    printf '%s\n' 'Aprobado' > "$result/estado-$run.txt"
  else
    failed=1
    printf '%s\n' 'Fallido' > "$result/estado-$run.txt"
  fi
  report='docs/evidencia-arquitectura-asincrona.json'
  if [[ -f "$report" && "$report" -nt "$marker" ]]; then
    cp "$report" "$result/mediciones-$run.json"
  fi
done

node --input-type=module - "$result" <<'JS'
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const dir=process.argv[2];
const rows=[];
for(let i=1;i<=3;i++){
  const file=`${dir}/mediciones-${i}.json`;
  const r=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
  const runPassed=readFileSync(`${dir}/estado-${i}.txt`,'utf8').trim()==='Aprobado';
  rows.push({ejecucion:i,estado:runPassed&&r.status==='Aprobado'?'Aprobado':'Fallido',busquedas:r.scanCount??0,p95BusquedaMs:r.scanP95Ms??null,cobros:r.checkoutCount??0,maximoCobroMs:r.checkoutMaxMs??null,maximoRespuestaGatewayMs:r.heartbeatUnderPasswordLoadMaxMs??null,ventasConservadas:r.salesPreserved??0,reintentoSinDuplicados:r.retryDidNotDuplicate??false});
}
const summary={fecha:new Date().toISOString(),rnf:'RNF-03',alcance:'Gateway HTTP y SQLite en worker. No incluye tiempos de interacción/renderizado del navegador ni impresión. Datos de ensayo y catálogo de 12 productos; no es una prueba de escala nacional.',criterios:{p95BusquedaMs:1000,maximoCobroMs:3000},aprobado:rows.every(r=>r.estado==='Aprobado'&&r.busquedas===100&&r.cobros===30&&r.p95BusquedaMs!==null&&r.p95BusquedaMs<=1000&&r.maximoCobroMs!==null&&r.maximoCobroMs<=3000),ejecuciones:rows};
writeFileSync(`${dir}/resumen.json`,JSON.stringify(summary,null,2));
console.table(rows);
console.log('Resultado:',summary.aprobado?'APROBADO':'NO APROBADO; revisar logs');
console.log('Archivos guardados en:',dir);
if(!summary.aprobado)process.exitCode=1;
JS
if [[ "$failed" -ne 0 ]]; then exit 1; fi
