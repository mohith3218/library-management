import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/lib/ui";
import { AuthCard, Field } from "@/lib/auth-ui";
import { jwtAuth } from "@/integrations/jwt-auth";
export default function Forgot() {
  const [token, setToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get("reset"),
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (token !== null)
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
  }, [token]);
  async function submit(e) {
    e.preventDefault();
    if (
      token &&
      (password.length < 15 ||
        new TextEncoder().encode(password).length > 72 ||
        password !== confirm)
    ) {
      toast.error(
        "Enter matching passwords of at least 15 characters and no more than 72 UTF-8 bytes.",
      );
      return;
    }
    setBusy(true);
    try {
      if (token) {
        await jwtAuth.reset(token, password);
        setToken(null);
        setPassword("");
        setConfirm("");
        setDone("Password set. You can sign in if your account is active.");
      } else {
        await jwtAuth.recover(email);
        setDone("If the account is eligible, a link will arrive by email.");
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.code === "RECOVERY_UNAVAILABLE"
          ? "Email password recovery is unavailable. Contact the librarian."
          : token
            ? "Unable to set your password. Try requesting a fresh link."
            : "Unable to request recovery. Try again later.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthCard title={token ? "Set password" : "Forgot password"}>
      {done ? (
        <p role="status" className="text-sm text-muted-foreground">
          {done}
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          {token ? (
            <>
              <Field label="New password">
                <input
                  className="input-field"
                  required
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field label="Confirm password">
                <input
                  className="input-field"
                  required
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </Field>
            </>
          ) : (
            <Field label="Email">
              <input
                className="input-field"
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          )}
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />}
            {token ? "Set password" : "Send recovery link"}
          </button>
        </form>
      )}
      <Link className="mt-4 block text-sm text-gold" to="/login">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
