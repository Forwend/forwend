import type { Metadata } from "next";
import { SandstoneScreen } from "@/screens/sandstone/sandstone-screen";
import { NO_INDEX } from "@/shared/config/site";

export const metadata: Metadata = {
  title: "Landing experiment",
  robots: NO_INDEX,
};

export default function SandstonePage() {
  return <SandstoneScreen />;
}
