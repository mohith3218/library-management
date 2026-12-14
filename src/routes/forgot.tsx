import { Link } from "react-router-dom";
import { useState } from "react";
import { toast } from "sonner";
import { accountApi } from "@/integrations/supabase/account-api";
import { errText, Spinner } from "@/lib/ui";
import { AuthCard, Field } from "@/lib/auth-ui";

const FAIL = "Details did not match.";

export default function Forgot() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [identifier, setIdentifier] = useState("");
  const [question, setQuestion] = useState("");
  const [f, setF] = useState({ answer: "", pin: "", phone: "", branch: "", pw: "", pw2: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function step1(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) { setErrs({ identifier: "Enter your email" }); return; }
    setErrs({}); setBusy(true);
    try {
      const r = await accountApi.recoveryQuestion({ identifier });
      if (!r.question) toast.error(FAIL);
      else { setQuestion(r.question); setStep(2); }
    } catch (error) { toast.error(errText(error)); }
    setBusy(false);
  }

  async function step2(e: React.FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.answer.trim()) er.answer = "Required";
    if (!/^\d{4,6}$/.test(f.pin)) er.pin = "4–6 digits";
    if (!/^\d{10}$/.test(f.phone)) er.phone = "10-digit mobile";
    if (f.pw.length < 6) er.pw = "At least 6 characters";
    if (f.pw !== f.pw2) er.pw2 = "Passwords do not match";
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await accountApi.recoveryReset({ identifier, pin: f.pin, answer: f.answer, phone: f.phone, branch: f.branch, newPassword: f.pw });
      if (r.ok) { setStep(3); toast.success("Password updated"); } else toast.error(FAIL);
    } catch (error) { toast.error(errText(error)); }
    setBusy(false);
  }

  return (
    <AuthCard title="Forgot password">
      {step === 1 && (
        <form onSubmit={step1} className="space-y-4" noValidate>
          <Field label="Email" err={errs.identifier}><input className="input-field" type="email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} /></Field>
          <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />} Continue</button>
        </form>
      )}
      {step === 2 && (
        <form onSubmit={step2} className="space-y-3" noValidate>
          <p className="rounded-xl bg-secondary p-3 text-sm">{question}</p>
          <Field label="Answer" err={errs.answer}><input className="input-field" value={f.answer} onChange={set("answer")} /></Field>
          <Field label="Recovery PIN" err={errs.pin}><input type="password" inputMode="numeric" maxLength={6} className="input-field" value={f.pin} onChange={set("pin")} /></Field>
          <Field label="Confirm mobile number" err={errs.phone}><input inputMode="numeric" maxLength={10} className="input-field" value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Branch code or name (students only)"><input className="input-field" value={f.branch} onChange={set("branch")} /></Field>
          <Field label="New password" err={errs.pw}><input type="password" className="input-field" value={f.pw} onChange={set("pw")} /></Field>
          <Field label="Confirm new password" err={errs.pw2}><input type="password" className="input-field" value={f.pw2} onChange={set("pw2")} /></Field>
          <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />} Reset password</button>
        </form>
      )}
      {step === 3 && (
        <>
          <p className="text-sm text-muted-foreground">Your password has been changed.</p>
          <Link to="/login" className="btn-primary mt-4 w-full">Sign in</Link>
        </>
      )}
      <p className="mt-5 text-center text-xs text-muted-foreground">Still stuck? Contact the library desk with your member ID.</p>
      <p className="mt-2 text-center text-sm"><Link to="/login" className="text-gold">Back to sign in</Link></p>
    </AuthCard>
  );
}
