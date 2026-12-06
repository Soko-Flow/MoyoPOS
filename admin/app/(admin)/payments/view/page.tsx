import type { Metadata } from "next";
import { PaymentDetail } from "@/components/pages/payment-detail";

export const metadata: Metadata = { title: "Payment" };

export default function Page() {
  return <PaymentDetail />;
}
