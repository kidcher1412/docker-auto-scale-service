FROM docker:24.0.5-cli

RUN apk add --no-cache docker-cli-compose

# copy code Node.js vào
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY autoscaler.js ./

# copy docker + plugin từ stage 1
COPY --from=0 /usr/local/bin/docker /usr/local/bin/docker
COPY --from=0 /usr/libexec/docker/cli-plugins/docker-compose /usr/libexec/docker/cli-plugins/docker-compose

CMD ["node", "autoscaler.js"]