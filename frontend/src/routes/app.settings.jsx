import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtAuth, jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { AcademicCategories } from "./academic-categories";
import { isStaffRole, useAuth } from "@/lib/auth-context";
import { accountApi } from "@/integrations/supabase/account-api";
import { Confirm, PageHeader, Spinner } from "@/lib/ui";
const RULES = [
  ["student_borrow_days", "Student borrow days"],
  ["teacher_borrow_days", "Teacher borrow days"],
  ["max_books_per_student", "Max books per student"],
  ["max_books_per_teacher", "Max books per teacher"],
  ["daily_fine_rate", "Daily fine (₹)"],
  ["warning_days_before_due", "Warning days before due"],
  ["max_renewals", "Max renewals"],
];
export default function SettingsPage() {
  const { profile, role, refresh, signOut } = useAuth();
  const [p, setP] = useState({
    name: profile.name,
    phone: profile.phone ?? "",
    avatar: profile.avatar ?? "",
    picture_visibility: profile.picture_visibility ?? "everyone",
    monthly_reading_goal: String(profile.monthly_reading_goal ?? ""),
  });
  const [pw, setPw] = useState({ cur: "", n: "", n2: "" });
  const [rules, setRules] = useState({});
  const [fontSize, setFontSize] = useState("16");
  const [delPw, setDelPw] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const fs = localStorage.getItem("lf-font") ?? "16";
    setFontSize(fs);
    if (jwtMode && isStaffRole(role)) {
      void apiResult(libraryApi.settings()).then(({ data, error }) => {
        if (error) toast.error(error.message);
        if (data)
          setRules(
            Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])),
          );
      });
      return;
    }
    if (isStaffRole(role))
      void getSupabase()
        .from("settings")
        .select("key,value")
        .then(({ data }) => {
          const m = {};
          for (const r of data ?? []) m[r.key] = String(r.value);
          setRules(m);
        });
  }, [role]);
  useEffect(() => {
    document.documentElement.style.fontSize = `${fontSize}px`;
    localStorage.setItem("lf-font", fontSize);
  }, [fontSize]);
  async function saveProfile(e) {
    e.preventDefault();
    if (p.name.trim().length < 2) return toast.error("Enter your name");
    if (p.phone && !/^\d{10}$/.test(p.phone)) return toast.error("Mobile must be 10 digits");
    setBusy("p");
    const { error } = await (jwtMode
      ? apiResult(
          libraryApi.updateProfile({
            name: p.name.trim(),
            phone: p.phone || null,
            avatar: p.avatar || null,
            pictureVisibility: p.picture_visibility,
            monthlyReadingGoal: p.monthly_reading_goal ? Number(p.monthly_reading_goal) : null,
          }),
        )
      : getSupabase()
          .from("profiles")
          .update({
            name: p.name.trim(),
            phone: p.phone || null,
            avatar: p.avatar || null,
            picture_visibility: p.picture_visibility,
            monthly_reading_goal: p.monthly_reading_goal ? Number(p.monthly_reading_goal) : null,
          })
          .eq("id", profile.id));
    setBusy("");
    if (error) return toast.error(error.message);
    toast.success("Profile saved");
    void refresh();
  }
  async function changePw(e) {
    e.preventDefault();
    if (pw.n.length < (jwtMode ? 15 : 6))
      return toast.error(
        jwtMode
          ? "New password must be at least 15 characters"
          : "New password must be at least 6 characters",
      );
    if (pw.n !== pw.n2) return toast.error("Passwords do not match");
    setBusy("pw");
    if (jwtMode) {
      const { error } = await apiResult(jwtAuth.changePassword(pw.cur, pw.n));
      setBusy("");
      if (error) return toast.error(error.message);
      toast.success("Password changed. Sign in again to continue.");
      await signOut();
      return;
    }
    const { error: e1 } = await getSupabase().auth.signInWithPassword({
      email: profile.email,
      password: pw.cur,
    });
    if (e1) {
      setBusy("");
      return toast.error("Current password is incorrect");
    }
    const { error } = await getSupabase().auth.updateUser({ password: pw.n });
    setBusy("");
    if (error) return toast.error(error.message);
    toast.success("Password changed");
    setPw({ cur: "", n: "", n2: "" });
  }
  async function saveRules(e) {
    e.preventDefault();
    setBusy("r");
    if (jwtMode) {
      const warning = rules.warning_days_before_due;
      const { error } = await apiResult(
        libraryApi.updateSettings(warning?.trim() ? Number(warning) : NaN),
      );
      setBusy("");
      if (error) return toast.error(error.message);
      toast.success("Rules saved");
      return;
    }
    for (const [k] of RULES) {
      const v = Number(rules[k]);
      if (!Number.isFinite(v) || v < 0) {
        setBusy("");
        return toast.error(`Invalid value for ${k}`);
      }
      const { error } = await getSupabase()
        .from("settings")
        .update({ value: String(v) })
        .eq("key", k);
      if (error) {
        setBusy("");
        return toast.error(error.message);
      }
    }
    setBusy("");
    toast.success("Rules saved");
  }
  async function deleteAccount() {
    setBusy("d");
    try {
      if (jwtMode) {
        const { error } = await apiResult(libraryApi.closeProfile(delPw));
        if (error) toast.error(error.message);
        else {
          toast.success("Account closed");
          await signOut();
        }
        setBusy("");
        return;
      }
      const r = await accountApi.deleteAccount({ password: delPw });
      if (!r.ok) toast.error(r.message);
      else {
        toast.success("Account deleted");
        await signOut();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
    setBusy("");
  }
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={saveProfile} className="card-surface space-y-3 p-5">
          <h2 className="font-semibold">Profile</h2>
          <div>
            <label className="label-text">Name</label>
            <input
              className="input-field"
              value={p.name}
              onChange={(e) => setP({ ...p, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label-text">Mobile</label>
            <input
              className="input-field"
              inputMode="numeric"
              maxLength={10}
              value={p.phone}
              onChange={(e) => setP({ ...p, phone: e.target.value })}
            />
          </div>
          <div>
            <label className="label-text">Avatar image link</label>
            <input
              className="input-field"
              value={p.avatar}
              onChange={(e) => setP({ ...p, avatar: e.target.value })}
            />
          </div>
          <div>
            <label className="label-text">Picture visibility</label>
            <select
              className="input-field"
              value={p.picture_visibility}
              onChange={(e) => setP({ ...p, picture_visibility: e.target.value })}
            >
              <option value="everyone">Everyone</option>
              <option value="staff">Staff only</option>
              <option value="nobody">Nobody</option>
            </select>
          </div>
          <div>
            <label className="label-text">Monthly reading goal (books)</label>
            <input
              type="number"
              min={0}
              className="input-field"
              value={p.monthly_reading_goal}
              onChange={(e) => setP({ ...p, monthly_reading_goal: e.target.value })}
            />
          </div>
          <button className="btn-primary" disabled={busy === "p"}>
            {busy === "p" && <Spinner />} Save profile
          </button>
        </form>
        <div className="space-y-4">
          <div className="card-surface space-y-3 p-5">
            <h2 className="font-semibold">Appearance</h2>
            <div>
              <label className="label-text">Font size</label>
              <select
                className="input-field"
                value={fontSize}
                onChange={(e) => setFontSize(e.target.value)}
              >
                <option value="14">Small</option>
                <option value="16">Normal</option>
                <option value="18">Large</option>
              </select>
            </div>
            <p className="text-xs text-muted-foreground">LibFlow uses its dark luxury theme.</p>
          </div>
          <form onSubmit={changePw} className="card-surface space-y-3 p-5">
            <h2 className="font-semibold">Change password</h2>
            <input
              type="password"
              className="input-field"
              placeholder="Current password"
              value={pw.cur}
              onChange={(e) => setPw({ ...pw, cur: e.target.value })}
            />
            <input
              type="password"
              className="input-field"
              placeholder="New password"
              value={pw.n}
              onChange={(e) => setPw({ ...pw, n: e.target.value })}
            />
            <input
              type="password"
              className="input-field"
              placeholder="Confirm new password"
              value={pw.n2}
              onChange={(e) => setPw({ ...pw, n2: e.target.value })}
            />
            <button className="btn-primary" disabled={busy === "pw"}>
              {busy === "pw" && <Spinner />} Change password
            </button>
          </form>
        </div>
        {isStaffRole(role) && (
          <form onSubmit={saveRules} className="card-surface space-y-3 p-5">
            <h2 className="font-semibold">Library rules</h2>
            <div className="grid grid-cols-2 gap-3">
              {RULES.map(([k, l]) => (
                <div key={k}>
                  <label className="label-text">{l}</label>
                  <input
                    type="number"
                    min={0}
                    className="input-field"
                    value={rules[k] ?? ""}
                    readOnly={jwtMode && k !== "warning_days_before_due"}
                    onChange={(e) => setRules({ ...rules, [k]: e.target.value })}
                  />
                </div>
              ))}
            </div>
            <button className="btn-primary" disabled={busy === "r"}>
              {busy === "r" && <Spinner />} Save rules
            </button>
          </form>
        )}
        {jwtMode && isStaffRole(role) && <AcademicCategories />}
        {role !== "librarian" && (
          <div className="card-surface space-y-3 border-primary/40 p-5">
            <h2 className="font-semibold text-primary">Delete my account</h2>
            <p className="text-sm text-muted-foreground">
              {jwtMode
                ? "Close your account and remove access. Library transaction records are kept."
                : "This permanently removes your account. Enter your password to confirm."}
            </p>
            <input
              type="password"
              className="input-field"
              placeholder="Password"
              value={delPw}
              onChange={(e) => setDelPw(e.target.value)}
            />
            <button className="btn-primary" disabled={!delPw} onClick={() => setDelOpen(true)}>
              Delete account
            </button>
          </div>
        )}
      </div>
      <Confirm
        open={delOpen}
        onClose={() => setDelOpen(false)}
        title="Delete account?"
        message="This cannot be undone."
        onConfirm={deleteAccount}
        busy={busy === "d"}
        confirmText={jwtMode ? "Close account" : "Delete forever"}
      />
    </>
  );
}
