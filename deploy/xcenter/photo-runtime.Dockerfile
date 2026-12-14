# The API's existing Node 24 Alpine runtime, with media and PDF preview tools.
ARG BASE_IMAGE=node:24-alpine
FROM ${BASE_IMAGE} AS photo-runtime
RUN apk add --no-cache libheif-tools libheif-libde265 ffmpeg poppler-utils

# Use this target for API and release fixture verification. The final target
# keeps the production runtime unchanged.
FROM photo-runtime AS verification
RUN apk add --no-cache openssl

FROM photo-runtime AS production
