#!/usr/bin/env bash
set -euo pipefail
destination="${RUNNER_TEMP:-/tmp}/nexo-quality-tools"
mkdir -p "$destination"
cd "$destination"
curl --fail --location --proto '=https' --proto-redir '=https' --retry 3 -o apache-jmeter-5.6.3.tgz https://archive.apache.org/dist/jmeter/binaries/apache-jmeter-5.6.3.tgz
curl --fail --location --proto '=https' --proto-redir '=https' --retry 3 -o apache-jmeter-5.6.3.tgz.sha512 https://archive.apache.org/dist/jmeter/binaries/apache-jmeter-5.6.3.tgz.sha512
expected="$(awk '{print $1}' apache-jmeter-5.6.3.tgz.sha512)"
[[ "$expected" =~ ^[a-fA-F0-9]{128}$ ]]
printf '%s  %s\n' "$expected" apache-jmeter-5.6.3.tgz | sha512sum --check -
tar -xzf apache-jmeter-5.6.3.tgz
if [[ -n "${GITHUB_ENV:-}" ]]; then
 printf 'QUALITY_JMETER_JAR=%s/apache-jmeter-5.6.3/bin/ApacheJMeter.jar\n' "$destination" >> "$GITHUB_ENV"
fi
printf 'Apache JMeter 5.6.3 verificado e instalado en %s\n' "$destination"
