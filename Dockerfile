FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node . .
RUN npm run build && mkdir -p /data && chown node:node /data
USER node
ENV PORT=3000 BIND_HOST=0.0.0.0 SCOUT_DB=/data/scout.sqlite
VOLUME ["/data"]
EXPOSE 3000
CMD ["npm","start"]
