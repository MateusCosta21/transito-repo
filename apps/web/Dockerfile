FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web/static /usr/share/nginx/html
USER 101
EXPOSE 8080
