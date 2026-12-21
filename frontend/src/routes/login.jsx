import { Link, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { FieldError, Spinner } from "@/lib/ui";
import { AuthCard } from "@/lib/auth-ui";
import { jwtAuth, unauthorized } from "@/integrations/jwt-auth";
import { authApiMessage } from "@/integrations/auth-api-message";
export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState({});
  const [authOptions, setAuthOptions] = useState(null);
  useEffect(() => {
    let active = true;
    void jwtAuth
      .options()
      .then((data) => {
        if (active) setAuthOptions(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  async function submit(e) {
    e.preventDefault();
    const er = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) er.email = "Enter a valid email";
    if (!password) er.password = "Enter your password";
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await jwtAuth.login(email.trim(), password);
      void navigate("/app", { replace: true });
    } catch (error) {
      toast.error(
        unauthorized(error)
          ? "Invalid email or password, or account unavailable."
          : authApiMessage(error, "Unable to sign in. Check your details or try again later."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthCard title="Sign in">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label-text" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className="input-field"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FieldError msg={errs.email} />
        </div>
        <div>
          <label className="label-text" htmlFor="pw">
            Password
          </label>
          <div className="relative">
            <input
              id="pw"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              className="input-field pr-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted-foreground"
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <FieldError msg={errs.password} />
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner />} Sign in
        </button>
      </form>
      <p className="mt-4 text-xs text-muted-foreground">
        {authOptions?.emailVerificationRequired &&
          "New accounts must complete the emailed setup link before signing in. "}
        {authOptions?.emailVerificationRequired === false &&
          "Sign in with your registered email and password. "}
        Co-Librarians need Chief Librarian approval.
      </p>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm">
        <Link to="/forgot" className="text-gold hover:underline">
          Forgot password?
        </Link>
        <Link to="/register" className="text-muted-foreground hover:text-foreground">
          Create account
        </Link>
      </div>
    </AuthCard>
  );
}
