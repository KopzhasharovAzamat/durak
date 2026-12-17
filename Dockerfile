FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN echo '{"type":"module"}' > package.json && mkdir data && chown node:node data
ENV HOST=0.0.0.0 PORT=8090 SAVE_FILE=/app/data/tables.json
USER node
EXPOSE 8090
CMD ["node", "dist-server/main.js"]
