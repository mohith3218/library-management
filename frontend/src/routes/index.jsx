import { Link, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtAuth, jwtMode } from "@/integrations/jwt-auth";
import { Logo } from "@/lib/ui";
import { APP_NAME, brandSubtitle } from "@/lib/branding";
import { BookOpen, Bell, Smartphone } from "lucide-react";
export default function Landing() {
  const navigate = useNavigate();
  useEffect(() => {
    if (jwtMode) {
      let active = true;
      void jwtAuth
        .me()
        .then(() => {
          if (active) void navigate("/app", { replace: true });
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }
    void getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) void navigate("/app", { replace: true });
      });
  }, [navigate]);
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-5 py-10">
      <div className="flex items-center gap-3">
        <Logo />
        <div>
          <p className="font-heading text-lg font-bold">{APP_NAME}</p>
          <p className="text-xs text-muted-foreground">{brandSubtitle}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-center py-14">
        <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">
          Your digital library, <span className="text-primary">in your pocket.</span>
        </h1>
        <p className="mt-4 max-w-xl text-muted-foreground">
          Find books, track your loans and due dates, and get live updates the moment a book is
          issued or returned.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/login" className="btn-primary">
            Sign in
          </Link>
          <Link to="/register" className="btn-secondary">
            Create account
          </Link>
        </div>
        <div className="mt-12 grid gap-3 sm:grid-cols-3">
          {[
            { i: BookOpen, t: "Live stock", d: "See available copies in real time" },
            { i: Bell, t: "Due reminders", d: "Notifications before books are due" },
            { i: Smartphone, t: "Installable", d: "Add to your home screen" },
          ].map(({ i: I, t, d }) => (
            <div key={t} className="card-surface p-4">
              <I className="h-5 w-5 text-gold" />
              <p className="mt-2 font-semibold">{t}</p>
              <p className="text-xs text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
