// SPDX-License-Identifier: AGPL-3.0-only
// These are issuer routes, never app-provided callback URLs. The web export
// reuses the same patterns for the first paint, before React starts.
export const interactionReturn = /^\/(?:interaction\/[A-Za-z0-9_-]{10,160}|(?:app-approval|account-approval)\/[A-Za-z0-9_-]{43})$/;
export const nativeReturn = /^\/native-session\?challenge=[A-Za-z0-9_-]{43}&state=[A-Za-z0-9_-]{43}(?:&callback_scheme=(?:authnjs-dashboard|xcenter-id))?$/;
export const authorizationEntry = /^\/(?:signin|signup|dashboard|profile|native-session)?$/;

export function isAuthorization(path:string, next:string) {
  return authorizationEntry.test(path) && (interactionReturn.test(next) || nativeReturn.test(next));
}
