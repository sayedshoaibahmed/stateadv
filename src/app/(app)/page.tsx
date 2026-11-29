import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";

/** The home address opens straight into a new bill. */
export default async function Home() {
  await requireUser();
  redirect("/bookings/new");
}
