import { Link } from "react-router-dom";
import { cloneElement, useId } from "react";
import { FieldError, Logo } from "@/lib/ui";
import { APP_NAME, brandSubtitle } from "@/lib/branding";
export const QUESTIONS = [
  "What is your mother's maiden name?",
  "What was the name of your first school?",
  "What is the name of your village or home town?",
  "What was the name of your first pet?",
  "What is your favourite food?",
  "What is your best friend's name?",
];
export function AuthCard({ title, children }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-3">
          <Logo />
          <div>
            <p className="font-heading text-lg font-bold">{APP_NAME}</p>
            <p className="text-xs text-muted-foreground">{brandSubtitle}</p>
          </div>
        </Link>
        <div className="card-surface p-6">
          <h1 className="mb-5 text-xl font-bold">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}
export function Field({ label, err, children }) {
  const id = useId();
  return (
    <div>
      <label className="label-text" htmlFor={id}>
        {label}
      </label>
      {cloneElement(
        children,
        err ? { id, "aria-invalid": true, "aria-describedby": id + "-error" } : { id },
      )}
      {err && (
        <div id={id + "-error"}>
          <FieldError msg={err} />
        </div>
      )}
    </div>
  );
}
