FROM node:24-bookworm-slim AS js
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
FROM python:3.12-slim-bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=js /usr/local/bin/node /usr/local/bin/
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m runner
COPY --from=js --chown=runner /app/node_modules node_modules
COPY gateway gateway
COPY public public
RUN mkdir -p node_modules/@huggingface/transformers/.cache && chown runner node_modules/@huggingface/transformers/.cache
USER runner
ENV MR_DB=/home/runner/db.sqlite
CMD ["uvicorn","gateway.app:app","--host","0.0.0.0","--port","8765"]
