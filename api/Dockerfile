FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY api.js ./
CMD ["node", "api.js"]