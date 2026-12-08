FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json angular.json tsconfig.json ./
COPY src src
COPY public public
RUN npm ci --no-audit --no-fund && npm run build && rm -rf node_modules /root/.npm
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/workbench/browser/ /usr/share/nginx/html/
