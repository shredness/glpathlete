# The app is static files, so the image is a build step and a web server with nothing else in it.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# The unprivileged image runs as uid 101 and listens on 8080.
FROM nginxinc/nginx-unprivileged:alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
# Each writes its optional part when the container starts, or nothing when it is off.
COPY --chmod=755 deploy/garmin.sh /docker-entrypoint.d/30-garmin.sh
COPY --chmod=755 deploy/sync.sh /docker-entrypoint.d/30-sync.sh
# A new volume mounted here takes this folder's owner, so nginx can write to it.
USER root
RUN install -d -o 101 -g 101 -m 700 /data
USER 101
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
