// SPDX-License-Identifier: AGPL-3.0-only

// Production activation requires an explicitly pinned
// Ed25519 public key and successful release acceptance.
//
// Never obtain the trust key from the update server,
// downloaded metadata, environment variables or
// renderer-controlled configuration.

export const desktopBundleTrust=Object.freeze({
  enabled:false,

  // Enable only after end-to-end update acceptance.
  updatesEnabled:false,

  publicKey:null
});
