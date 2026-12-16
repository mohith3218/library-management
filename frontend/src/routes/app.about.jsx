import { Logo, PageHeader } from "@/lib/ui";
import { APP_NAME, brandSubtitle } from "@/lib/branding";
const CONTRIBUTORS = ["P. Dhunesh", "P. Mohan", "B. Harsha"];
export default function About() {
  return (
    <>
      <PageHeader title="About" />
      <div className="card-surface p-6 text-center">
        <div className="flex justify-center">
          <Logo size={64} />
        </div>
        <h2 className="mt-4 font-heading text-2xl font-bold">{APP_NAME}</h2>
        <p className="text-sm text-muted-foreground">{brandSubtitle}</p>
        <h3 className="mt-4 text-sm">Project contributors</h3>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {CONTRIBUTORS.map((name) => (
            <div key={name} className="rounded-xl bg-secondary p-4">
              <p className="font-semibold">{name}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
