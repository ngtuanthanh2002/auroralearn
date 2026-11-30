# API PianoAI. Build từ THƯ MỤC GỐC repo (cần analyzer/ và kaggle/):
#   docker compose -f server/docker-compose.yml up -d --build
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# ffprobe (đo thời lượng audio upload)
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY server/requirements.txt server/requirements.txt
RUN pip install -r server/requirements.txt

# Kaggle CLI chỉ cần khi bật KaggleDispatcher (đủ 3 biến KAGGLE_*).
ARG INSTALL_KAGGLE_CLI=false
RUN if [ "$INSTALL_KAGGLE_CLI" = "true" ]; then pip install kaggle==2.2.4; fi

# Chỉ lấy package analyzer (logic thuần: schema, theory, export) - không cài extra [audio].
COPY analyzer/pianoai_analyzer analyzer/pianoai_analyzer
COPY kaggle kaggle
COPY server server

ENV ANALYZER_PATH=/app/analyzer

RUN useradd --create-home --uid 10001 app \
    && mkdir -p /app/server/data \
    && chown -R app:app /app/server/data

USER app
WORKDIR /app/server
EXPOSE 8010

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8010/api/health', timeout=4)"

CMD ["sh", "/app/server/docker-entrypoint.sh"]
