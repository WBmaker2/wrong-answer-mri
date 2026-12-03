/**
 * Optional Firebase identity adapter.
 *
 * The local Vite API leaves this unconfigured and uses classroom codes +
 * local bearer tokens. The Firebase Functions entry configures it so the
 * browser can use Google (teacher) and anonymous (student) Firebase Auth.
 */
export interface ExternalIdentity {
  uid: string;
  email?: string;
  name?: string;
}

export interface ExternalAuthAdapter {
  verifyStudent(idToken: string): Promise<ExternalIdentity>;
  verifyTeacher(idToken: string): Promise<ExternalIdentity>;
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
