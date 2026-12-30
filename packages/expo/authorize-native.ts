import { AuthRequest, CodeChallengeMethod, ResponseType, fetchDiscoveryAsync } from 'expo-auth-session';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import {isNativeCancellation,matchesNativeCallback} from './managed-signin-urls';

const supportedScopes: readonly string[] = ['openid','profile','email','age_range','app_data','friends','offline_access',
  'files_read','files_write','tracked_own','tracked_read','tracked_write','tracked_read_all','tracked_write_all','shared_files_read',
  'calendars_read','calendars_write','contacts_read','contacts_write',
  'manage_photo_libraries','manage_music_libraries','manage_recording_libraries','manage_note_libraries',
  'manage_pdf_libraries','manage_code_libraries','manage_zip_libraries','manage_app_libraries',
  'manage_vector_libraries','manage_spreadsheet_libraries','manage_presentation_libraries','manage_model_libraries'];

export type NativeAuthorizationOptions = {
  issuer: string;
  clientId: string;
  redirectUri: string;
  scopes?: readonly string[];
  nonce?: string;
  promptConsent?: boolean;
};

export type NativeAuthorizationCode = {
  code: string;
  verifier: string;
  nonce: string;
  redirectUri: string;
};

function https(value: string) {
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
}

/** Obtain a code for the host's approved public sign-in client. */
export async function authorizeNative({ issuer, clientId, redirectUri,scopes=['openid'],nonce:providedNonce,promptConsent=false }: NativeAuthorizationOptions):
  Promise<NativeAuthorizationCode | null> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    throw new Error('Use the website backend to start web sign-in');
  }
  if (!https(issuer) || !https(redirectUri) || !clientId) {
    throw new Error('Expected an HTTPS issuer, verified HTTPS app link and registered public client');
  }
  if(Platform.OS==='ios'&&Number.parseFloat(Platform.Version)<17.4){
    throw new Error('This registered HTTPS callback requires iOS 17.4 or newer. Use the secure backend sign-in handoff on this device.');
  }
  const discovery = await fetchDiscoveryAsync(issuer);
  if (discovery.discoveryDocument?.issuer !== issuer ||
    !discovery.authorizationEndpoint || !https(discovery.authorizationEndpoint) ||
    !discovery.tokenEndpoint || !https(discovery.tokenEndpoint) ||
    [discovery.authorizationEndpoint,discovery.tokenEndpoint].some(endpoint=>new URL(endpoint).origin!==new URL(issuer).origin)) {
    throw new Error('Invalid issuer discovery');
  }
  if(scopes.length>supportedScopes.length||scopes.some(scope=>!(supportedScopes as readonly string[]).includes(scope)))throw new Error('Unsupported X-Center permission scope');
  if(providedNonce&&!/^[A-Za-z0-9_-]{22,256}$/.test(providedNonce))throw new Error('Use a cryptographically random transaction nonce');
  const nonce = providedNonce??randomUUID();
  const request = new AuthRequest({
    clientId, redirectUri, responseType: ResponseType.Code, scopes: [...new Set(['openid',...scopes])],
    usePKCE: true, codeChallengeMethod: CodeChallengeMethod.S256, extraParams: { nonce,...(promptConsent||scopes.includes('offline_access')?{prompt:'consent'}:{}) },
  });
  const result = await request.promptAsync(discovery,{preferUniversalLinks:true});
  if (result.type === 'cancel' || result.type === 'dismiss') return null;
  if (result.type === 'error' && isNativeCancellation(result.url,redirectUri,request.state,issuer)) return null;
  if (result.type !== 'success' || result.params.state !== request.state ||
    !result.params.code || !request.codeVerifier || !matchesNativeCallback(result.url,redirectUri)) {
    throw new Error('Authorization could not be completed');
  }
  return { code: result.params.code, verifier: request.codeVerifier, nonce, redirectUri };
}
