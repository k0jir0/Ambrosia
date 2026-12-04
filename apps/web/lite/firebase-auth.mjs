const endpoint = "https://identitytoolkit.googleapis.com/v1/accounts:";
const errors = {
  EMAIL_EXISTS: "An account could not be created with those details. Try signing in or resetting your password.",
  INVALID_LOGIN_CREDENTIALS: "The email or password is incorrect.",
  INVALID_PASSWORD: "The email or password is incorrect.",
  EMAIL_NOT_FOUND: "The email or password is incorrect.",
  USER_DISABLED: "Sign-in is unavailable for this account.",
  INVALID_EMAIL: "Enter a valid email address.",
  WEAK_PASSWORD: "Choose a stronger password and try again.",
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: "Choose a password that meets the project's password policy.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Too many attempts. Please try again later.",
  OPERATION_NOT_ALLOWED: "Email/password sign-in is not enabled for this site.",
  INVALID_ID_TOKEN: "This verification session has expired. Sign in again.",
  TOKEN_EXPIRED: "This verification session has expired. Sign in again.",
};

// Firebase's default email action handler completes verification and password resets.
// Only account routes use this client. It never receives journal data or stores bearer tokens.
export function firebaseAuth(key, request = fetch) {
  async function post(action, body) {
    if (!key) throw new Error("Email sign-in is not configured for this site.");
    const response = await request(`${endpoint}${action}?key=${encodeURIComponent(key)}`, {
      method: "POST", credentials: "omit", redirect: "error", referrerPolicy: "strict-origin",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) {
      const code = result?.error?.message?.split(" : ")[0];
      if (body.requestType === "PASSWORD_RESET" && code === "EMAIL_NOT_FOUND") return;
      throw new Error(errors[code] ?? `Firebase could not complete this request (${response.status}).`);
    }
    return result;
  }
  async function passwordRequest(action, email, password) {
    const result = await post(action, { email, password, returnSecureToken: true });
    if (!result?.idToken || !result.localId) throw new Error("Firebase did not return valid sign-in details.");
    return result;
  }
  return {
    async signup(email, password) {
      const { idToken } = await passwordRequest("signUp", email, password);
      return idToken;
    },
    verify: idToken => post("sendOobCode", { requestType: "VERIFY_EMAIL", idToken }),
    reset: email => post("sendOobCode", { requestType: "PASSWORD_RESET", email }),
    async login(email, password) {
      const { idToken, localId, expiresIn } = await passwordRequest("signInWithPassword", email, password);
      const { users } = await post("lookup", { idToken });
      const user = users?.find(account => account.localId === localId);
      if (!user?.email) throw new Error("Firebase did not return an account for this sign-in.");
      if (user.emailVerified !== true) return { verificationToken: idToken };
      const seconds = Number(expiresIn);
      if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("Firebase returned an invalid session lifetime.");
      return { session: { email: user.email, expiresAt: Date.now() + seconds * 1000 } };
    },
  };
}

// A tab-local display receipt, not authorization for the device's journal.
export const sessionKey = "ambrosia.lite.identity.v1";
export function currentIdentity(storage) {
  const raw = storage.getItem(sessionKey);
  if (raw === null) return null;
  const session = JSON.parse(raw);
  if (typeof session?.email !== "string" || !Number.isFinite(session.expiresAt)) {
    throw new Error("The local sign-in state is invalid. Sign out to clear it.");
  }
  if (session.expiresAt <= Date.now()) {
    storage.removeItem(sessionKey);
    return null;
  }
  return session;
}
