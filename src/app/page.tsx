import { redirect } from "next/navigation";
import { getAuthStatus, getWorkspaceSnapshot } from "@/lib/finance-service";
import FinanceDashboard from "@/components/FinanceDashboard";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{
    ws?: string;
    month?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const auth = await getAuthStatus();

  if (!auth.authenticated) {
    redirect("/login");
  }

  const snapshot = await getWorkspaceSnapshot(params.ws, params.month);
  if (!snapshot) {
    redirect("/login");
  }

  return <FinanceDashboard snapshot={snapshot} />;
}
