# Built from a release folder:
# docker build -f deploy/docker/daemon.Dockerfile --build-context scripts=deploy/docker --build-arg VERSION=1.2.3 release/v1.2.3
FROM debian:13-slim
ARG VERSION
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates nftables git && apt-get clean
ADD airlink-daemon-${VERSION}-linux-${TARGETARCH}.tar.gz /opt/airlink/
COPY --from=scripts daemon-entrypoint.sh /usr/local/bin/entrypoint
ENTRYPOINT ["entrypoint"]
