#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
JMETER_BIN="${JMETER_BIN:-$HOME/.local/nexo-jmeter/apache-jmeter-5.6.3/bin/jmeter}"
if [[ ! -x "$JMETER_BIN" ]]; then printf '%s\n' 'Activa el entorno de JMeter antes de abrirlo.' >&2; exit 1; fi
if [[ -n "${1:-}" ]]; then
 if [[ ! -f "$1/accounts.json" ]]; then printf '%s\n' 'Indica la carpeta del laboratorio iniciado, que contiene accounts.json.' >&2; exit 1; fi
 exec "$JMETER_BIN" -Jlanguage=es -Jcredentials="$1/accounts.json" -t tests/jmeter/nexo.jmx
fi
exec "$JMETER_BIN" -Jlanguage=es -t tests/jmeter/nexo.jmx
