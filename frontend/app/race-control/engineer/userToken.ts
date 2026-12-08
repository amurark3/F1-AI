const USER_TOKEN_KEY = "f1ai_user_token";

/** The server-issued identity (localStorage); null when absent or the browser blocks storage. */
export function getUserToken(): string | null {
  try {
    return window.localStorage.getItem(USER_TOKEN_KEY);
  } catch {
    return null; // without storage the chat simply runs without memory
  }
}

export function storeUserToken(token: string): void {
  try {
    window.localStorage.setItem(USER_TOKEN_KEY, token);
  } catch {
    // blocked storage: the next question asks for a fresh token again
  }
}
