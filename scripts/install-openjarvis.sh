#!/usr/bin/env bash
# OpenJarvis (Stanford) kurulumu: resmi kurulum betiğini çalıştırır, sonra LiteLLM'e bağlamayı anlatır.
# Resmi kaynak: https://openjarvis.stanford.edu/  (Apache 2.0)
set -euo pipefail
echo "==> OpenJarvis resmi kurulum betiği indiriliyor (okuyup onaylamak için: curl -fsSL https://open-jarvis.github.io/OpenJarvis/install.sh)"
curl -fsSL https://open-jarvis.github.io/OpenJarvis/install.sh | bash
echo
echo "==> Sonraki adımlar (elle):"
echo "    jarvis init                  # donanımı algılar, motor/model önerir"
echo "    jarvis serve &               # OpenAI uyumlu API: http://localhost:8000"
echo "    curl -s http://localhost:8000/v1/models   # çalıştığını doğrulayın"
echo "    gateway/litellm.config.yaml içinde 'jarvis-local' bloğunun yorumunu kaldırın"
echo "    docker compose restart litellm"
