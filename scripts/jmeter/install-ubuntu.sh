#!/usr/bin/env bash
set -euo pipefail
if [[ "$(uname -s)" != Linux ]]; then printf '%s\n' 'Ejecuta este instalador en Ubuntu.' >&2; exit 1; fi
case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) printf '%s\n' 'Arquitectura no contemplada; usa Ubuntu x64 o ARM64.' >&2; exit 1 ;; esac
sudo apt update
sudo apt install -y default-jre curl unzip xz-utils openssl sysstat build-essential python3 time
tools="$HOME/.local/nexo-jmeter"
mkdir -p "$tools/cache" "$tools/node24"
archive="node-v24.15.0-linux-$arch.tar.xz"
curl -fL --proto '=https' --proto-redir '=https' --retry 3 "https://nodejs.org/dist/v24.15.0/$archive" -o "$tools/cache/$archive"
curl -fL --proto '=https' --proto-redir '=https' --retry 3 'https://nodejs.org/dist/v24.15.0/SHASUMS256.txt' -o "$tools/cache/node-SHASUMS256.txt"
expected=$(awk -v name="$archive" '$2==name {print $1}' "$tools/cache/node-SHASUMS256.txt")
if [[ -z "$expected" ]]; then printf '%s\n' 'No se encontró el checksum de Node.' >&2; exit 1; fi
printf '%s  %s\n' "$expected" "$tools/cache/$archive" | sha256sum -c -
tar -xJf "$tools/cache/$archive" -C "$tools/node24" --strip-components=1
jmeter='apache-jmeter-5.6.3.tgz'
curl -fL --proto '=https' --proto-redir '=https' --retry 3 "https://dlcdn.apache.org/jmeter/binaries/$jmeter" -o "$tools/cache/$jmeter"
curl -fL --proto '=https' --proto-redir '=https' --retry 3 "https://downloads.apache.org/jmeter/binaries/$jmeter.sha512" -o "$tools/cache/$jmeter.sha512"
expected=$(grep -Eo '[0-9a-fA-F]{128}' "$tools/cache/$jmeter.sha512" | head -n 1)
printf '%s  %s\n' "$expected" "$tools/cache/$jmeter" | sha512sum -c -
tar -xzf "$tools/cache/$jmeter" -C "$tools"
printf 'export PATH="%s/node24/bin:$PATH"\nexport JMETER_BIN="%s/apache-jmeter-5.6.3/bin/jmeter"\n' "$tools" "$tools" > "$tools/entorno.sh"
printf '\nInstalación terminada. Ejecuta:\nsource "%s/entorno.sh"\nnpm ci\n' "$tools"
