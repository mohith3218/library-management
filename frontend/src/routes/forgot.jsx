import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { accountApi } from "@/integrations/supabase/account-api";
import { errText, Spinner } from "@/lib/ui";
import { AuthCard, Field } from "@/lib/auth-ui";
import { jwtAuth, jwtMode } from "@/integrations/jwt-auth";
const FAIL = "Details did not match.";
export default function Forgot() {
  return jwtMode ? <EmailRecovery /> : <LegacyRecovery />;
}
function EmailRecovery() {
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
    } catch {
      toast.error(
        token
          ? "Unable to set your password. Try requesting a fresh link."
          : "Unable to request recovery. Try again later.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthCard title={token ? "Set password" : "Recover account"}>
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
function LegacyRecovery() {
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState("");
  const [question, setQuestion] = useState("");
  const [f, setF] = useState({ answer: "", pin: "", phone: "", branch: "", pw: "", pw2: "" });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function step1(e) {
    e.preventDefault();
    if (!identifier.trim()) {
      setErrs({ identifier: "Enter your email" });
      return;
    }
    setErrs({});
    setBusy(true);
    try {
      const r = await accountApi.recoveryQuestion({ identifier });
      if (!r.question) toast.error(FAIL);
      else {
        setQuestion(r.question);
        setStep(2);
      }
    } catch (error) {
      toast.error(errText(error));
    }
    setBusy(false);
  }
  async function step2(e) {
    e.preventDefault();
    const er = {};
    if (!f.answer.trim()) er.answer = "Required";
    if (!/^\d{4,6}$/.test(f.pin)) er.pin = "4–6 digits";
    if (!/^\d{10}$/.test(f.phone)) er.phone = "10-digit mobile";
    if (f.pw.length < 6) er.pw = "At least 6 characters";
    if (f.pw !== f.pw2) er.pw2 = "Passwords do not match";
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await accountApi.recoveryReset({
        identifier,
        pin: f.pin,
        answer: f.answer,
        phone: f.phone,
        branch: f.branch,
        newPassword: f.pw,
      });
      if (r.ok) {
        setStep(3);
        toast.success("Password updated");
      } else toast.error(FAIL);
    } catch (error) {
      toast.error(errText(error));
    }
    setBusy(false);
  }
  return (
    <AuthCard title="Forgot password">
      {step === 1 && (
        <form onSubmit={step1} className="space-y-4" noValidate>
          <Field label="Email" err={errs.identifier}>
            <input
              className="input-field"
              type="email"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </Field>
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Continue
          </button>
        </form>
      )}
      {step === 2 && (
        <form onSubmit={step2} className="space-y-3" noValidate>
          <p className="rounded-xl bg-secondary p-3 text-sm">{question}</p>
          <Field label="Answer" err={errs.answer}>
            <input className="input-field" value={f.answer} onChange={set("answer")} />
          </Field>
          <Field label="Recovery PIN" err={errs.pin}>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              className="input-field"
              value={f.pin}
              onChange={set("pin")}
            />
          </Field>
          <Field label="Confirm mobile number" err={errs.phone}>
            <input
              inputMode="numeric"
              maxLength={10}
              className="input-field"
              value={f.phone}
              onChange={set("phone")}
            />
          </Field>
          <Field label="Branch code or name (students only)">
            <input className="input-field" value={f.branch} onChange={set("branch")} />
          </Field>
          <Field label="New password" err={errs.pw}>
            <input type="password" className="input-field" value={f.pw} onChange={set("pw")} />
          </Field>
          <Field label="Confirm new password" err={errs.pw2}>
            <input type="password" className="input-field" value={f.pw2} onChange={set("pw2")} />
          </Field>
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Reset password
          </button>
        </form>
      )}
      {step === 3 && (
        <>
          <p className="text-sm text-muted-foreground">Your password has been changed.</p>
          <Link to="/login" className="btn-primary mt-4 w-full">
            Sign in
          </Link>
        </>
      )}
      <p className="mt-5 text-center text-xs text-muted-foreground">
        Still stuck? Contact the library desk with your member ID.
      </p>
      <p className="mt-2 text-center text-sm">
        <Link to="/login" className="text-gold">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}
