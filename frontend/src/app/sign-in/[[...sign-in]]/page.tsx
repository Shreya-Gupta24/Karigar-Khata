import { Suspense } from "react";
import { OtpAuthCard } from "@/components/auth/OtpAuthCard";

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ method?: string }>;
}) {
  const params = await searchParams;
  const initialMethod = params.method === "email" ? "email" : "phone";
  return <OtpAuthCard mode="sign-in" initialMethod={initialMethod} />;
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ method?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-stone-600 text-sm">
          Loading sign-in...
        </div>
      }
    >
      <SignInContent searchParams={searchParams} />
    </Suspense>
  );
}
