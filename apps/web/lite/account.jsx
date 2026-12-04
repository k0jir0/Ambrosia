import { useState } from "react";
import { AuthFrame, buttonClass, inputClass } from "../src/components/auth-pages";
import { firebaseAuth, sessionKey } from "./firebase-auth.mjs";

const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const auth = firebaseAuth(key);
const titles = { login: "Sign in", signup: "Create an account", "forgot-password": "Reset your password",
  "verify-email": "Verify your email", "reset-password": "Choose a new password" };
export const accountRoutes = Object.keys(titles);
const linkClass = "focus-ring font-semibold text-teal hover:underline";

export function LiteAccount({ route, ready, identity, onExit }) {
  const signup = route === "signup", reset = route === "forgot-password";
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [token, setToken] = useState("");
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim(), password = String(data.get("password") ?? "");
    setPending(true); setMessage(""); setProblem("");
    try {
      if (token) {
        await auth.verify(token);
        setMessage("Verification email requested. Check your inbox, then sign in again.");
      } else if (reset) {
        await auth.reset(email);
        setMessage("If an account exists for that email, check your inbox for a password reset link.");
      } else if (signup) {
        const verification = await auth.signup(email, password);
        form.reset(); setToken(verification);
        setMessage("Account created. Verify your email before signing in.");
        await auth.verify(verification);
        setMessage("Account created. Check your inbox for the verification link, then sign in.");
      } else {
        const result = await auth.login(email, password);
        form.reset();
        if (result.verificationToken) {
          setToken(result.verificationToken);
          setMessage("Verify your email before signing in. You can request another verification link below.");
        } else {
          sessionStorage.setItem(sessionKey, JSON.stringify(result.session));
          location.assign("/app/");
        }
      }
    } catch (error) {
      setProblem(error.message);
    } finally { setPending(false); }
  }
  return <AuthFrame localJournal eyebrow="Ambrosia Lite account" title={titles[route]}
    copy="Firebase handles your email and password. Signing in does not sync or lock this journal: anyone using this browser profile can open it.">
    {!key ? <p role="status">Email sign-in is not configured on this site. You can still use the local journal.</p> :
      route === "verify-email" || route === "reset-password" ? <p>Open the link in your Firebase email to finish this step, then return here to sign in.</p> :
      identity ? <div className="space-y-5"><p>Signed in as {identity.email} in this tab.</p>
        <a className={linkClass} href="/app/">Open journal</a><button type="button" className={buttonClass} onClick={onExit}>Sign out</button></div> :
      <form method="post" onSubmit={submit}><fieldset disabled={!ready || pending} className="space-y-5">
        {!token && <><label className="block text-sm font-medium">Email<input className={inputClass} name="email" type="email" autoComplete="email" required/></label>
          {!reset && <label className="block text-sm font-medium">Password<input className={inputClass} name="password" type="password"
            autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 15 : undefined} required/>
            {signup && <span className="text-xs text-ink/55">Use at least 15 characters.</span>}</label>}</>}
        {message && <p role="status">{message}</p>}
        {problem && <p role="alert" className="lite-error">{problem}</p>}
        <button disabled={!ready || pending} className={buttonClass}>{pending ? "Please wait..." :
          token ? "Resend verification email" : reset ? "Send reset link" : titles[route]}</button>
      </fieldset></form>}
    <nav aria-label="Account options" className="mt-5 flex flex-wrap gap-4 text-sm">
      {(route !== "login" || token) && <a className={linkClass} href="/login/">Back to sign in</a>}
      {route === "login" && !identity && <><a className={linkClass} href="/signup/">Create an account</a><a className={linkClass} href="/forgot-password/">Forgot password?</a></>}
    </nav>
  </AuthFrame>;
}
