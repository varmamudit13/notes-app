import {
  PublicClientApplication,
  type AccountInfo,
  type Configuration,
} from '@azure/msal-browser';

const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID?.trim();
const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID?.trim();
const redirectUri = new URL(import.meta.env.BASE_URL, window.location.origin).toString();

export const entraConfigured = Boolean(clientId && tenantId);

function randomBase64Url(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getEntraAuthorizationUrl(): string {
  const query = new URLSearchParams({
    client_id: clientId ?? 'entra-not-configured',
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: 'openid profile email',
    state: randomBase64Url(),
    nonce: randomBase64Url(),
    code_challenge: randomBase64Url(),
    code_challenge_method: 'S256',
  });
  return `https://login.microsoftonline.com/${encodeURIComponent(tenantId || 'common')}/oauth2/v2.0/authorize?${query}`;
}

let client: PublicClientApplication | undefined;

function getClient(): PublicClientApplication {
  if (!clientId || !tenantId) {
    throw new Error('Microsoft Entra sign-in is not configured. Set VITE_ENTRA_CLIENT_ID and VITE_ENTRA_TENANT_ID.');
  }
  if (!client) {
    const configuration: Configuration = {
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}`,
        redirectUri,
        postLogoutRedirectUri: redirectUri,
      },
      cache: { cacheLocation: 'sessionStorage' },
    };
    client = new PublicClientApplication(configuration);
  }
  return client;
}

export async function initializeEntra(): Promise<AccountInfo | null> {
  if (!entraConfigured) return null;
  const instance = getClient();
  await instance.initialize();
  const result = await instance.handleRedirectPromise();
  const account = result?.account ?? instance.getAllAccounts()[0] ?? null;
  if (account) instance.setActiveAccount(account);
  return account;
}

export async function signInWithEntra(): Promise<void> {
  await getClient().loginRedirect({ scopes: ['openid', 'profile', 'email'] });
}

export async function signOutFromEntra(): Promise<void> {
  const instance = getClient();
  await instance.logoutRedirect({
    account: instance.getActiveAccount(),
    postLogoutRedirectUri: redirectUri,
  });
}
