import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, NotReady, PageShell } from "@/components/PageShell";
import { entitlementFor } from "@/lib/account";
import { startCheckout } from "@/app/account/actions";
import { primaryButton, secondaryButton } from "@/components/ui";
import { cleanDeviceName, isChallenge, isState } from "@/lib/appAuth";
import { PLANS } from "@/lib/plans";
import { appSignInEnabled } from "@/lib/config";
import { getCurrentUser } from "@/lib/supabase/server";
import { ApproveSignIn } from "./ApproveSignIn";

export const metadata: Metadata = { title: "Open DSLR Snap", robots: { index: false } };

/** The page the app opens in the browser. Once approved, it hands a one-time code back to the app. */
export default function AppSignInPage({ searchParams }: PageProps<"/app/sign-in">) {
  return (
    <PageShell title="Sign in to DSLR Snap">
      {appSignInEnabled ? (
        <Suspense>
          <Approve searchParams={searchParams} />
        </Suspense>
      ) : (
        <NotReady />
      )}
    </PageShell>
  );
}

async function Approve({ searchParams }: Pick<PageProps<"/app/sign-in">, "searchParams">) {
  const sp = await searchParams;
  const { challenge, state, name, upgrade, checkout } = sp;
  if (!isChallenge(challenge) || !isState(state)) {
    return (
      <Card>
        <p>This link is incomplete. In DSLR Snap, open Account and press Sign in again.</p>
      </Card>
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    const q = new URLSearchParams({ challenge, state, name: cleanDeviceName(name) });
    if (upgrade === "1") q.set("upgrade", "1");
    redirect(`/login?next=${encodeURIComponent(`/app/sign-in?${q}`)}`);
  }
  const ent = await entitlementFor(user.id);
  const self = `/app/sign-in?${new URLSearchParams({ challenge, state, name: cleanDeviceName(name) })}`;
  if (upgrade === "1" && !ent.active) {
    // The app's Upgrade button: pay first, then come back here to hand the plan to the booth.
    return (
      <Card>
        <p className="text-muted">Signed in as {user.email}</p>
        <p className="mt-2 text-lg">
          Choose a plan for <span className="font-semibold">{cleanDeviceName(name)}</span>
        </p>
        <p className="mt-1 text-sm text-muted">The watermark goes as soon as you&apos;ve paid, and the booth keeps everything you set up.</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {PLANS.map((p) => (
            <form key={p.id} action={startCheckout} className="flex flex-col gap-2 rounded-xl border border-line p-4">
              <input type="hidden" name="plan" value={p.id} />
              <input type="hidden" name="back" value={self} />
              <p className="font-semibold">{p.name}</p>
              <p>
                <span className="text-2xl font-semibold">{p.price}</span>
                <span className="text-muted">{p.period}</span>
              </p>
              <p className="text-sm text-muted">{p.note}</p>
              <button className={p.featured ? primaryButton : secondaryButton}>Choose {p.name.toLowerCase()}</button>
            </form>
          ))}
        </div>
        <a href={self} className="mt-4 inline-block text-sm text-muted hover:underline">Connect without a plan for now</a>
      </Card>
    );
  }
  return (
    <Card>
      <p className="text-muted">Signed in as {user.email}</p>
      <p className="mt-2 text-lg">
        Connect <span className="font-semibold">{cleanDeviceName(name)}</span> to your account?
      </p>
      {checkout === "done" && (
        <p className="mt-2 text-sm text-ok">
          Thanks, your payment went through.{ent.active ? "" : " The booth picks up your plan within a minute of connecting."}
        </p>
      )}
      {!ent.active && checkout !== "done" && (
        <p className="mt-2 text-sm text-muted">
          You don&apos;t have a plan yet, so the booth stays in trial mode until you <a href="/account/billing?tab=plan" className="text-accent">choose one</a>.
        </p>
      )}
      <ApproveSignIn challenge={challenge} state={state} />
    </Card>
  );
}
