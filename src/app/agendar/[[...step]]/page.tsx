import { Booking } from "@/components/booking";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "Agende seu horário | Fade",
  description: "Escolha seus serviços e reserve seu horário na Fade.",
};
export const viewport: Viewport = {
  themeColor: "#0b0d10",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};
export default function BookingPage() {
  return <Booking />;
}
