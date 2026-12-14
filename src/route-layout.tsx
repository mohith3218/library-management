import { useEffect } from "react";
import { Link, Outlet, ScrollRestoration, useMatches } from "react-router-dom";
import { Toaster } from "sonner";
import { Spinner } from "./lib/ui";

type PageMetadata = {
  title: string;
  description: string;
};

export function Root() {
  const metadata = useMatches().at(-1)?.handle as PageMetadata | undefined;

  useEffect(() => {
    if (!metadata) return;
    document.title = metadata.title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", metadata.description);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", metadata.title);
    document
      .querySelector('meta[property="og:description"]')
      ?.setAttribute("content", metadata.description);
  }, [metadata]);

  return (
    <>
      <Outlet />
      <Toaster theme="dark" position="top-center" richColors />
      <ScrollRestoration />
    </>
  );
}

export function LoadingPage() {
  return (
    <div
      className="flex min-h-screen items-center justify-center"
      role="status"
      aria-label="Loading page"
    >
      <Spinner />
    </div>
  );
}

export function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link to="/" className="btn-primary">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export function RouteError() {
  useEffect(() => {
    document.title = "Page error — LibFlow 360";
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button className="btn-primary" onClick={() => window.location.reload()}>
            Try again
          </button>
          <a href="/" className="btn-secondary">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}
