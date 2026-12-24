export interface AdminCredentials {
  username: string;
  password: string;
}

export function adminGateAccepts({ username, password }: AdminCredentials): boolean {
  return username === 'admin' && password === 'admin';
}
