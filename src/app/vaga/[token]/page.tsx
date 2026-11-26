import { WaitlistInvite } from "@/components/waitlist-invite";
export const metadata = {
  title: "Uma vaga para você · Fade",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function OfferPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <WaitlistInvite token={(await params).token} />;
}
