import { currentIdentity, firebaseAuth, sessionKey } from "../web/lite/firebase-auth.mjs";

// Also runnable as a native browser module. All credentials/responses are synthetic.
function check(condition, message) { if (!condition) throw new Error(message); }
function service(...responses) {
  const calls = [];
  const auth = firebaseAuth("test-key", async (url, options) => {
    const target = new URL(url);
    check(target.origin === "https://identitytoolkit.googleapis.com" && target.search === "?key=test-key", "Wrong destination");
    check(options.method === "POST" && options.credentials === "omit" && options.redirect === "error", "Unsafe request");
    calls.push([target.pathname, JSON.parse(options.body)]);
    const next = responses.shift();
    check(next, "Unexpected Firebase request");
    return Response.json(next, {status: next.error ? 400 : 200});
  });
  return { auth, calls };
}
const email = "test@example.invalid", password = "synthetic password", localId = "test-id", idToken = "test-token";
const signed = { localId, idToken, expiresIn: "3600", refreshToken: "unused" };
const lookup = emailVerified => ({ users: [{ localId, email, emailVerified }] });
{
  const { auth, calls } = service(signed, {});
  await auth.verify(await auth.signup(email, password));
  check(JSON.stringify(calls) === JSON.stringify([
    ["/v1/accounts:signUp", {email,password,returnSecureToken:true}],
    ["/v1/accounts:sendOobCode", {requestType:"VERIFY_EMAIL",idToken}],
  ]), "Signup or verification payload changed");
}
{
  const { auth, calls } = service(signed, lookup(false), signed, lookup(true));
  const pending = await auth.login(email, password);
  check(!pending.session && pending.verificationToken === idToken, "Unverified account got a session");
  const { session } = await auth.login(email, password);
  check(calls[0][0] === "/v1/accounts:signInWithPassword" && calls[1][0] === "/v1/accounts:lookup", "Wrong login sequence");
  check(calls[1][1].idToken === idToken && session.email === email && session.expiresAt > Date.now(), "Missing verified identity");
  check(Object.keys(session).sort().join() === "email,expiresAt", "Bearer credential persisted");
  const values = new Map([[sessionKey, JSON.stringify(session)], ["journal", "unchanged"]]);
  const storage = { getItem: key => values.get(key) ?? null, removeItem: key => values.delete(key) };
  check(currentIdentity(storage).email === email, "Lost tab session");
  values.set(sessionKey, JSON.stringify({...session, expiresAt:0}));
  check(currentIdentity(storage) === null && values.size === 1 && values.has("journal"), "Expiry touched the journal");
}
{
  const { auth, calls } = service({}, {error:{message:"EMAIL_NOT_FOUND"}}, {error:{message:"TOO_MANY_ATTEMPTS_TRY_LATER"}});
  await auth.reset(email); await auth.reset(email);
  check(calls.every(([path, body]) => path === "/v1/accounts:sendOobCode" && body.email === email && body.requestType === "PASSWORD_RESET"), "Wrong reset request");
  let limited = false;
  try { await auth.reset(email); } catch (error) { limited = error.message.includes("Too many attempts"); }
  check(limited, "Reset rate limit reported as success");
}
{
  let requested = false, unavailable = false;
  try { await firebaseAuth("", () => { requested = true; }).login(email, password); }
  catch (error) { unavailable = error.message.includes("not configured"); }
  check(unavailable && !requested, "Missing configuration did not fail closed");
}
