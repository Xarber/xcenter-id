# The API's existing Node 24 Alpine runtime, extended only with a HEIC decoder.
ARG BASE_IMAGE=node:24-alpine
FROM ${BASE_IMAGE} AS photo-runtime
RUN apk add --no-cache libheif-tools libheif-libde265 ffmpeg

# Use this target for API and release fixture verification. The final target
# keeps the production runtime unchanged.
FROM photo-runtime AS verification
RUN apk add --no-cache openssl

FROM photo-runtime AS production
