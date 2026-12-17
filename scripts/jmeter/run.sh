#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "$(uname -s)" != Linux ]]; then printf '%s\n' 'Ejecuta este controlador en Ubuntu.' >&2; exit 1; fi
test="${1:-}"
if [[ ! "$test" =~ ^[1-5]$ ]]; then printf '%s\n' 'Uso: bash scripts/jmeter/run.sh 1|2|3|4|5'; exit 1; fi
JMETER_BIN="${JMETER_BIN:-$HOME/apache-jmeter-5.6.3/bin/jmeter}"
if [[ ! -x "$JMETER_BIN" ]]; then printf '%s\n' 'No se encontró JMeter. Define JMETER_BIN con la ruta a bin/jmeter.' >&2; exit 1; fi
for tool in node openssl java pidstat; do if ! command -v "$tool" >/dev/null 2>&1; then printf 'Falta %s. Consulta docs/JMeter_Ubuntu_Paso_a_Paso.md\n' "$tool" >&2; exit 1; fi; done
node -e 'if(Number(process.versions.node.split(".")[0])<24)throw Error("Se requiere Node 24 o superior")'
mkdir -p resultados-jmeter data/pruebas-jmeter
result="$(pwd)/resultados-jmeter/prueba-$test-$(date +%Y%m%d-%H%M%S)-$$"
mkdir -p "$result"
{ date --iso-8601=seconds; uname -a; node --version; java -version; lscpu; free -h; } > "$result/equipo.txt" 2>&1
lab_pid='';monitor_pid=''
cleanup(){ if [[ -n "$monitor_pid" ]]; then kill "$monitor_pid" 2>/dev/null || true; wait "$monitor_pid" 2>/dev/null || true; monitor_pid=''; fi; if [[ -n "$lab_pid" ]]; then kill "$lab_pid" 2>/dev/null || true; wait "$lab_pid" 2>/dev/null || true; lab_pid=''; fi; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
run(){
 local name="$1" users="$2" loops="$3" mode="$4" offline="$5" delay="$6" seconds="$7" type="$8"
 local output="$result/$name" lab expected_search=0 expected_sales=0
 mkdir -p "$output"
 lab=$(mktemp -d "$(pwd)/data/pruebas-jmeter/lab-XXXXXX")
 local args=(start --dir "$lab" --boxes "$users")
 if [[ "$offline" == yes ]]; then args+=(--offline); fi
 node scripts/jmeter-lab.js "${args[@]}" > "$output/laboratorio.log" 2>&1 & lab_pid=$!
 local ready=no
 for i in $(seq 1 180); do
  if grep -q LAB_READY "$output/laboratorio.log"; then ready=yes; break; fi
  if ! kill -0 "$lab_pid" 2>/dev/null; then cat "$output/laboratorio.log"; return 1; fi
  sleep 1
 done
 if [[ "$ready" != yes ]]; then cat "$output/laboratorio.log"; printf '%s\n' 'El laboratorio no inició en tres minutos.' >&2; return 1; fi
 pidstat -h -u -r -d -p "$lab_pid" 1 > "$output/recursos-node.log" 2>&1 & monitor_pid=$!
 printf '\nEjecutando %s. Resultados: %s\n' "$name" "$output"
 "$JMETER_BIN" -Jlanguage=es -n -t tests/jmeter/nexo.jmx -l "$output/muestras.jtl" -j "$output/jmeter.log" -e -o "$output/html" \
  -Jusers="$users" -Jloops="$loops" -Jmode="$mode" -Jdelay="$delay" -Jseconds="$seconds" -Jramp=1 -Jcredentials="$lab/accounts.json" \
  -Jjmeter.save.saveservice.output_format=csv -Jjmeter.save.saveservice.timestamp_format=ms \
  2>&1 | tee "$output/ejecucion.log"
 if [[ "$offline" == yes && "$type" != recovery ]]; then node scripts/jmeter-lab.js status --dir "$lab" > "$output/verificacion.json";
 else node scripts/jmeter-lab.js recover --dir "$lab" > "$output/verificacion.json"; fi
 if [[ "$loops" -gt 0 ]]; then
  if [[ "$mode" != sale ]]; then expected_search=$((users*loops)); fi
  if [[ "$mode" != search ]]; then expected_sales=$((users*loops)); fi
 fi
 node scripts/jmeter-results.js "$output/muestras.jtl" "$output/verificacion.json" "$type" "$expected_search" "$expected_sales" | tee "$output/resumen.log"
 cleanup
}
case "$test" in
 1) run busquedas 1 100 search no 0 1200 search ;;
 2) run cobros-conectados 1 30 sale no 0 1200 sale; run cobros-offline 1 30 sale yes 0 1200 sale ;;
 3) for users in 1 5 10; do run "carga-$users" "$users" 100 both no 0 1200 load; done ;;
 4) run recuperacion 1 100 sale yes 0 1200 recovery ;;
 5) printf '%s\n' 'Este ensayo dura ocho horas y dos minutos. Mantén Ubuntu encendido y sin suspensión.'; run resistencia-8h 1 -1 both yes 10000 28920 endurance ;;
esac
printf '\nTerminado. Resultados y reportes HTML: %s\n' "$result"
node scripts/jmeter/informes-es.mjs "$(pwd)/resultados-jmeter"
printf '\nAbre la vista sencilla en español:\nxdg-open "%s/resultados-jmeter/inicio-es.html"\n' "$(pwd)"
