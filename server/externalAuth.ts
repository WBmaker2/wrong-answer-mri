/**
 * Optional Firebase identity adapter.
 *
 * The local Vite API leaves this unconfigured and uses classroom codes +
 * local bearer tokens. The Firebase Functions entry configures it so the
 * browser can use anonymous student Firebase Auth and App Check. Teachers
 * enter the teacher area with their own Gemini API key (BYOK).
 */
export interface ExternalIdentity {
  uid: string;
  email?: string;
  name?: string;
}

export interface ExternalAuthAdapter {
  verifyStudent(idToken: string): Promise<ExternalIdentity>;
  verifyAppCheck?(token: string): Promise<void>;
}

let adapter: ExternalAuthAdapter | null = null;

export function configureExternalAuth(next: ExternalAuthAdapter | null): void {
  adapter = next;
}

export function getExternalAuth(): ExternalAuthAdapter | null {
  return adapter;
}

export function externalAuthEnabled(): boolean {
  return adapter !== null;
}
