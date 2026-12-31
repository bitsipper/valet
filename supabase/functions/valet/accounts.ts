// Valet has one owner. Their account is made here, after index.ts has checked the access code, never by public sign-up.
// No imports, and only types that can be stripped, so the tests can run this file in Node.
const fail = (status: number, code: string, message: string) => Object.assign(new Error(message), { name: "Fail", status, code });

// deno-lint-ignore no-explicit-any
function check(error: any) {
  if (!error) return;
  if (error.code === "weak_password") throw fail(400, "weak", "Pick a stronger password. Longer is better, and avoid common ones.");
  if (error.code === "email_address_invalid" || error.code === "validation_failed") throw fail(400, "email", "That email address doesn't look right.");
  throw error;
}
const taken = () => fail(409, "taken", "This closet already has an owner. Sign in with that email.");

/** Makes the owner's account, or gives the owner a new password. Only call this once the access code was verified. */
// deno-lint-ignore no-explicit-any
export async function openAccount(db: any, input: { email?: unknown; password?: unknown }): Promise<{ email: string; created: boolean }> {
  const email = String(input?.email ?? "").trim().toLowerCase(), password = typeof input?.password === "string" ? input.password : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, "email", "That email address doesn't look right.");
  if (password.length < 8) throw fail(400, "weak", "Use at least 8 characters for the password.");
  if (new TextEncoder().encode(password).length > 72) throw fail(400, "weak", "That password is too long. Use 72 characters or fewer.");
  const owner = async (): Promise<string | null> => {
    const { data, error } = await db.from("members").select("user_id").maybeSingle();
    if (error) throw error;
    return data?.user_id ?? null;
  };
  // Supabase signs out every session of an account when an admin changes its password.
  const setPassword = async (id: string) => check((await db.auth.admin.updateUserById(id, { password, email_confirm: true })).error);

  const known = await owner();
  if (known) {
    const { data, error } = await db.auth.admin.getUserById(known);
    if (error) throw error;
    if (data.user.email?.toLowerCase() !== email) throw taken();
    await setPassword(known);
    return { email, created: false };
  }

  const make = () => db.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { valet: "owner" } });
  let made = await make(), id: string | undefined = made.data?.user?.id;
  if (made.error?.code === "email_exists" || made.error?.code === "user_already_exists") {
    const { data, error } = await db.rpc("find_account", { p_email: email }).maybeSingle();
    if (error) throw error;
    if (data?.ours) { id = data.id; await setPassword(data.id); } // an earlier try stopped half way
    else if (data) { // someone used public sign-up with this email. Start clean, so nothing they set up can sign in.
      const gone = await db.auth.admin.deleteUser(data.id);
      if (gone.error) throw gone.error;
      made = await make(); check(made.error); id = made.data.user.id;
    } else throw made.error;
  } else check(made.error);

  const { error } = await db.from("members").insert({ user_id: id });
  if (error) {
    if (error.code !== "23505") throw error;
    if (await owner() !== id) { // another call finished first, with another email
      await db.auth.admin.deleteUser(id);
      throw taken();
    }
  }
  return { email, created: true };
}

/** The user id behind `authorization: Bearer <token>` when it is the owner's, else null. Supabase Auth checks the token and its session. */
// deno-lint-ignore no-explicit-any
export async function memberFrom(req: Request, db: any): Promise<string | null> {
  const token = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return null; // also the publishable key, which is not a token
  const { data, error } = await db.auth.getUser(token);
  if (error && !(error.status >= 400 && error.status < 500 && error.status !== 429)) throw fail(503, "busy", "Your account can't be checked right now. Try again in a minute.");
  if (error || !data?.user?.id) return null;
  const { data: row, error: broken } = await db.from("members").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (broken) throw broken;
  return row?.user_id ?? null;
}

/** Lets a right access code pass, and throws for any other. After ten wrong ones within an hour, every code has to wait. See migration 0005. */
// deno-lint-ignore no-explicit-any
export async function checkCode(req: Request, db: any, opening = false) {
  const code = (req.headers.get("x-valet-code") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) throw opening ? fail(401, "code", "That access code isn't right.") : fail(401, "account", "Sign in again to use this.");
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)))].map((v) => v.toString(16).padStart(2, "0")).join("");
  let { data: said, error } = await db.rpc("check_code", { p_hash: hash });
  if (error?.code === "PGRST202" || error?.code === "42883") { // the database doesn't have migration 0005 yet
    console.error("check_code is missing, so wrong codes aren't counted");
    ({ data: said, error } = await db.from("access_codes").select("hash").eq("hash", hash).maybeSingle()); said = said ? "yes" : "no";
  }
  if (error) throw error;
  if (said === "wait") throw fail(429, "busy", "Too many wrong codes. Wait an hour, then try again. Your email and password still work.");
  if (said !== "yes") throw fail(401, "code", "That access code isn't right.");
}

// The largest request is a photo for tag or studio: 1100 pixels as JPEG, well under a megabyte. index.ts takes up to 6,000,000 letters of one.
// Without a sign-in or a code only two small ones are possible: a new account, and the alarm clock with its ticket.
const MOST = 6_100_000, LITTLE = 4_000;
// The body as JSON, {} when it isn't any, null when it is larger than `keep`. What is too large isn't kept in memory, but still taken in up to
// MOST: a phone whose sign-in ran out is still sending its photo, and must hear "sign in again" instead of a broken connection.
// deno-lint-ignore no-explicit-any
async function read(req: Request, keep: number): Promise<any> {
  if (!req.body) return {};
  if (Number(req.headers.get("content-length")) > MOST) { await req.body.cancel().catch(() => {}); return null; }
  let size = 0, parts: Uint8Array<ArrayBuffer>[] = [];
  for await (const part of req.body) { size += part.length; if (size > MOST) return null; if (size > keep) parts = []; else parts.push(part); }
  return size > keep ? null : await new Response(new Blob(parts)).json().catch(() => null) ?? {};
}

/** Who is asking, and what. Everything that is in the headers is checked before a large body is read. `user` is null for the access code, a new account and the alarm clock. */
// deno-lint-ignore no-explicit-any
export async function admit(req: Request, db: any): Promise<{ body: any; user: string | null }> {
  let user: string | null = null, known = false; // `known` means by the access code
  try { user = await memberFrom(req, db); if (!user && req.headers.get("x-valet-code")) { await checkCode(req, db); known = true; } }
  catch (e) { await read(req, 0).catch(() => {}); throw e; }
  const body = await read(req, user || known ? MOST : LITTLE), action = body?.action;
  if (action === "account") { if (!known) await checkCode(req, db, true); return { body, user: null }; } // an account can do everything but make accounts. That takes the code
  if (action === "tick") return { body, user: null }; // its ticket is checked by tick()
  if (!user && !known) throw fail(401, "account", "Sign in again to use this.");
  if (!body) throw fail(413, "image", "That's too large to send."); // only a photo can be, so it is told apart from trouble that passes
  return { body, user };
}
