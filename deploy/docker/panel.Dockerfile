# Built from a release folder:
# docker build -f deploy/docker/panel.Dockerfile --build-context scripts=deploy/docker --build-arg VERSION=1.2.3 release/v1.2.3
FROM debian:13-slim
ARG VERSION
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libatomic1 postgresql-client && apt-get clean \
  && useradd --system --uid 990 --home-dir /data --shell /usr/sbin/nologin airlink && install -d -o airlink -g airlink -m 700 /data
ADD airlink-panel-${VERSION}-linux-${TARGETARCH}.tar.gz /opt/airlink/
COPY --from=scripts panel-entrypoint.sh /usr/local/bin/entrypoint
COPY --from=scripts airlink-panel.sh /usr/local/bin/airlink-panel
ENV NODE_ENV=production AIRLINK_HOST=0.0.0.0 AIRLINK_PORT=8080 AIRLINK_DATA=/data AIRLINK_MASTER_KEY_FILE=/data/master.key AIRLINK_WEB=/opt/airlink/web
USER airlink
WORKDIR /data
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s CMD ["/opt/airlink/node", "-e", "fetch('http://127.0.0.1:8080/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["entrypoint"]
