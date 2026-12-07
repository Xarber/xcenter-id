# The API's existing Node 24 Alpine runtime, extended only with a HEIC decoder.
ARG BASE_IMAGE=node:24-alpine
FROM ${BASE_IMAGE}
RUN apk add --no-cache libheif-tools libheif-libde265 ffmpeg
