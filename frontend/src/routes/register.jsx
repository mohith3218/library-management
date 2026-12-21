import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { jwtAuth } from "@/integrations/jwt-auth";
import { authApiMessage } from "@/integrations/auth-api-message";
import { Spinner } from "@/lib/ui";
import { AuthCard, Field } from "@/lib/auth-ui";
export default function Register() {
  const [role, setRole] = useState("student");
  const [f, setF] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    roll: "",
    staffId: "",
    session: "2026-27",
  });
  const [cat, setCat] = useState("");
  const [branch, setBranch] = useState("");
  const [year, setYear] = useState("");
  const [branches, setBranches] = useState([]);
  const [years, setYears] = useState([]);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [academics, setAcademics] = useState();
  const [academicStatus, setAcademicStatus] = useState("loading");
  const [academicError, setAcademicError] = useState("");
  const [academicAttempt, setAcademicAttempt] = useState(0);
  const cats = academics?.categories ?? [];
  useEffect(() => {
    let active = true;
    void jwtAuth
      .academics()
      .then((data) => {
        if (active) {
          setAcademics(data);
          setAcademicStatus(data.categories.length ? "ready" : "empty");
        }
      })
      .catch((error) => {
        if (active) {
          setAcademicError(authApiMessage(error, "Academic choices could not be loaded."));
          setAcademicStatus("error");
        }
      });
    return () => {
      active = false;
    };
  }, [academicAttempt]);
  function retryAcademics() {
    setAcademicStatus("loading");
    setAcademicError("");
    setAcademicAttempt((attempt) => attempt + 1);
  }
  useEffect(() => {
    setBranch("");
    setYear("");
    if (!cat) {
      setBranches([]);
      setYears([]);
      return;
    }
    setBranches(academics?.branches.filter((item) => item.category_id === cat) ?? []);
    setYears(academics?.years.filter((item) => item.category_id === cat) ?? []);
  }, [cat, academics]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    const er = {};
    if (f.name.trim().length < 2) er.name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = "Enter a valid email";
    if (!/^\d{10}$/.test(f.phone)) er.phone = "Enter a 10-digit mobile number";
    if (f.password.length < 15) er.password = "At least 15 characters";
    if (new TextEncoder().encode(f.password).length > 72)
      er.password = "Use at most 72 UTF-8 bytes";
    if (role === "student") {
      if (!f.roll.trim()) er.roll = "Enter your roll number";
      if (!cat) er.cat = "Choose a category";
      if (!branch) er.branch = "Choose a branch";
      if (!year) er.year = "Choose a year";
    } else if (!f.staffId.trim()) er.staffId = "Enter your staff ID";
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const { emailVerificationRequired } = await jwtAuth.register({
        email: f.email.trim(),
        password: f.password,
        name: f.name.trim(),
        phone: f.phone,
        programRole: role,
        rollNumber: role === "student" ? f.roll.trim() : f.staffId.trim(),
        ...(role === "student"
          ? { categoryId: cat, branchId: branch, yearId: year, session: f.session }
          : {}),
      });
      if (emailVerificationRequired) {
        setDone(
          role === "co_librarian"
            ? "Registration submitted. If accepted, complete the emailed setup link and obtain Chief Librarian approval before signing in."
            : "Registration submitted. If accepted, complete the emailed setup link to activate your account before signing in.",
        );
      } else {
        setDone(
          role === "co_librarian"
            ? "Registration submitted. If accepted, wait for Chief Librarian approval before signing in with your email and password."
            : "Registration submitted. If accepted, you can sign in with your email and password.",
        );
      }
    } catch (error) {
      toast.error(
        authApiMessage(
          error,
          "Registration could not be completed. Check your details or try again later.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <AuthCard title="Registration">
        <p className="text-sm text-muted-foreground">{done}</p>
        <Link to="/login" className="btn-primary mt-5 w-full">
          Go to sign in
        </Link>
      </AuthCard>
    );
  return (
    <AuthCard title="Create account">
      <div className="mb-4 grid grid-cols-3 gap-2">
        {["student", "teacher", "co_librarian"].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={`rounded-xl border px-2 py-2 text-xs font-semibold ${role === r ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground"}`}
          >
            {r === "co_librarian" ? "Co-Librarian" : r.charAt(0).toUpperCase() + r.slice(1)}
          </button>
        ))}
      </div>
      {role === "co_librarian" && (
        <p className="mb-3 text-xs text-gold">
          Co-Librarian accounts need Chief Librarian approval.
        </p>
      )}
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Full name" err={errs.name}>
          <input className="input-field" value={f.name} onChange={set("name")} />
        </Field>
        <Field label="Email" err={errs.email}>
          <input type="email" className="input-field" value={f.email} onChange={set("email")} />
        </Field>
        <Field label="Mobile (10 digits)" err={errs.phone}>
          <input
            inputMode="numeric"
            maxLength={10}
            className="input-field"
            value={f.phone}
            onChange={set("phone")}
          />
        </Field>
        <Field label="Password (min 15)" err={errs.password}>
          <input
            type="password"
            autoComplete="new-password"
            className="input-field"
            value={f.password}
            onChange={set("password")}
          />
        </Field>
        {role === "student" ? (
          <>
            <Field label="Roll number" err={errs.roll}>
              <input className="input-field" value={f.roll} onChange={set("roll")} />
            </Field>
            <Field label="Category" err={errs.cat}>
              <select
                className="input-field"
                value={cat}
                disabled={academicStatus !== "ready"}
                onChange={(e) => setCat(e.target.value ? Number(e.target.value) : "")}
              >
                <option value="">Select…</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            {academicStatus === "loading" && (
              <p role="status" className="text-xs text-muted-foreground">
                Loading academic choices…
              </p>
            )}
            {(academicStatus === "error" || academicStatus === "empty") && (
              <div className="text-xs text-muted-foreground">
                <p role="status">
                  {academicStatus === "error"
                    ? academicError
                    : "No academic categories are available. Please contact the librarian."}
                </p>
                <button type="button" className="mt-2 text-gold underline" onClick={retryAcademics}>
                  Retry loading academic choices
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Branch" err={errs.branch}>
                <select
                  className="input-field"
                  value={branch}
                  disabled={!cat}
                  onChange={(e) => setBranch(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">Select…</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Academic year" err={errs.year}>
                <select
                  className="input-field"
                  value={year}
                  disabled={!cat}
                  onChange={(e) => setYear(e.target.value ? Number(e.target.value) : "")}
                >
                  <option value="">Select…</option>
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Session">
              <input className="input-field" value={f.session} onChange={set("session")} />
            </Field>
          </>
        ) : (
          <Field label="Staff ID" err={errs.staffId}>
            <input className="input-field" value={f.staffId} onChange={set("staffId")} />
          </Field>
        )}
        <button
          className="btn-primary w-full"
          disabled={busy || (role === "student" && academicStatus !== "ready")}
        >
          {busy && <Spinner />} Create account
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link to="/login" className="text-gold">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
