import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtAuth, jwtMode } from "@/integrations/jwt-auth";
import { Spinner } from "@/lib/ui";
import { AuthCard, Field, QUESTIONS } from "@/lib/auth-ui";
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
    pin: "",
    question: QUESTIONS[0],
    custom: "",
    answer: "",
  });
  const [cat, setCat] = useState("");
  const [branch, setBranch] = useState("");
  const [year, setYear] = useState("");
  const [cats, setCats] = useState([]);
  const [branches, setBranches] = useState([]);
  const [years, setYears] = useState([]);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [academics, setAcademics] = useState();
  useEffect(() => {
    if (jwtMode) {
      let active = true;
      void jwtAuth
        .academics()
        .then((data) => {
          if (active) {
            setAcademics(data);
            setCats(data.categories);
          }
        })
        .catch(() => {
          if (active) toast.error("Academic choices could not be loaded.");
        });
      return () => {
        active = false;
      };
    }
    void getSupabase()
      .from("categories")
      .select("*")
      .order("id")
      .then(({ data }) => setCats(data ?? []));
  }, []);
  useEffect(() => {
    setBranch("");
    setYear("");
    if (!cat) {
      setBranches([]);
      setYears([]);
      return;
    }
    if (jwtMode) {
      setBranches(academics?.branches.filter((item) => item.category_id === cat) ?? []);
      setYears(academics?.years.filter((item) => item.category_id === cat) ?? []);
      return;
    }
    void getSupabase()
      .from("branches")
      .select("*")
      .eq("category_id", cat)
      .eq("active", true)
      .order("name")
      .then(({ data }) => setBranches(data ?? []));
    void getSupabase()
      .from("academic_years")
      .select("*")
      .eq("category_id", cat)
      .order("year_number")
      .then(({ data }) => setYears(data ?? []));
  }, [cat, academics]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    const er = {};
    if (f.name.trim().length < 2) er.name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = "Enter a valid email";
    if (!/^\d{10}$/.test(f.phone)) er.phone = "Enter a 10-digit mobile number";
    if (f.password.length < (jwtMode ? 15 : 6))
      er.password = jwtMode ? "At least 15 characters" : "At least 6 characters";
    if (jwtMode && new TextEncoder().encode(f.password).length > 72)
      er.password = "Use at most 72 UTF-8 bytes";
    if (role === "student") {
      if (!f.roll.trim()) er.roll = "Enter your roll number";
      if (!cat) er.cat = "Choose a category";
      if (!branch) er.branch = "Choose a branch";
      if (!year) er.year = "Choose a year";
    } else if (!f.staffId.trim()) er.staffId = "Enter your staff ID";
    const q = f.question === "custom" ? f.custom.trim() : f.question;
    if (!jwtMode) {
      if (!/^\d{4,6}$/.test(f.pin)) er.pin = "PIN must be 4–6 digits";
      if (!q) er.custom = "Write your question";
      if (!f.answer.trim()) er.answer = "Enter an answer";
    }
    setErrs(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    if (jwtMode) {
      try {
        await jwtAuth.register({
          email: f.email,
          password: f.password,
          name: f.name,
          phone: f.phone,
          programRole: role,
          rollNumber: role === "student" ? f.roll : f.staffId,
          ...(role === "student"
            ? { categoryId: cat, branchId: branch, yearId: year, session: f.session }
            : {}),
        });
        setDone("Check your inbox for a setup link if your registration was accepted.");
      } catch {
        toast.error("Registration could not be completed. Check your details or try again later.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const { data, error } = await getSupabase().auth.signUp({
      email: f.email.trim(),
      password: f.password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          name: f.name.trim(),
          phone: f.phone,
          role,
          roll_number: role === "student" ? f.roll.trim() : f.staffId.trim(),
          category_id: role === "student" ? cat : null,
          branch_id: role === "student" ? branch : null,
          year_id: role === "student" ? year : null,
          session: f.session,
        },
      },
    });
    if (error) {
      setBusy(false);
      toast.error(
        /database error/i.test(error.message)
          ? "This roll number / staff ID or email is already registered. Use a different one or sign in."
          : error.message,
      );
      return;
    }
    let recoveryOk = false;
    if (data.session) {
      const { error: rErr } = await getSupabase().rpc("set_recovery", {
        p_pin: f.pin,
        p_question: q,
        p_answer: f.answer.trim(),
      });
      if (rErr) toast.error(rErr.message);
      else recoveryOk = true;
      await getSupabase().auth.signOut();
    }
    setBusy(false);
    if (role === "co_librarian") setDone("Submitted, awaiting Chief Librarian approval.");
    else if (data.session)
      setDone(
        recoveryOk
          ? "Account created. You can sign in now."
          : "Account created, but recovery details could not be saved. Contact the library desk.",
      );
    else setDone("Account created. Please confirm your email, then sign in.");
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
        <Field label={jwtMode ? "Password (min 15)" : "Password (min 6)"} err={errs.password}>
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
        {!jwtMode && (
          <div className="border-t border-border pt-3">
            <p className="mb-2 text-sm font-semibold">Account recovery</p>
            <Field label="Recovery PIN (4–6 digits)" err={errs.pin}>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                className="input-field"
                value={f.pin}
                onChange={set("pin")}
              />
            </Field>
            <div className="mt-3" />
            <Field label="Security question">
              <select className="input-field" value={f.question} onChange={set("question")}>
                {QUESTIONS.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
                <option value="custom">Write my own question…</option>
              </select>
            </Field>
            {f.question === "custom" && (
              <div className="mt-3">
                <Field label="Your question" err={errs.custom}>
                  <input className="input-field" value={f.custom} onChange={set("custom")} />
                </Field>
              </div>
            )}
            <div className="mt-3" />
            <Field label="Answer" err={errs.answer}>
              <input className="input-field" value={f.answer} onChange={set("answer")} />
            </Field>
          </div>
        )}
        <button className="btn-primary w-full" disabled={busy}>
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
