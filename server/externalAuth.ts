/**
 * Optional Firebase identity adapter.
 *
 * The local Vite API leaves this unconfigured and uses classroom codes +
 * local bearer tokens. The Firebase Functions entry configures it so the
 * browser can use Google (teacher) and anonymous (student) Firebase Auth
 * plus App Check. A teacher's Gemini API key (BYOK) only powers AI features and
 * never proves who the teacher is.
 */
export interface ExternalIdentity {
  uid: string;
  email?: string;
  name?: string;
}

export interface ExternalAuthAdapter {
  verifyStudent(idToken: string): Promise<ExternalIdentity>;
  /** Google 계정이 교사 허용 목록에 있을 때만 신원을 돌려줍니다. */
  verifyTeacher(idToken: string): Promise<ExternalIdentity>;
  verifyAppCheck?(token: string): Promise<void>;
}

/** 허용 목록을 읽지 못한 일시 오류입니다. 허용되지 않은 계정과 구분합니다. */
export class TeacherAllowlistUnavailableError extends Error {}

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
