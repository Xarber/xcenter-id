// SPDX-License-Identifier: AGPL-3.0-only

// Production verification identity is embedded at build time.
// Never accept a replacement key from the update server,
// environment variables or renderer-controlled configuration.

export const desktopBundleTrust=Object.freeze({
  enabled:true,
  updatesEnabled:true,
  publicKey:"-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAhPUcSzUVYC9I3o3ywNzxu6N/uwrqv63eR1HcRu2RL8k=\n-----END PUBLIC KEY-----\n"
});
