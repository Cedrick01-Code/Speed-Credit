FROM node:22-bookworm-slim

ENV WHATSAPP_SERVICE_PORT=3001
ENV WHATSAPP_SESSION_PATH=/app/data
ENV WHATSAPP_AUTH_PATH=/app/data/auth

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY src ./src
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3001
CMD ["npm","start"]
