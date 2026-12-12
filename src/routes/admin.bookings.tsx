import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShipmentList } from "@/components/admin/ShipmentList";

type S = { q?: string; id?: string; branch?: string };
export const Route = createFileRoute("/admin/bookings")({
  validateSearch: (s: Record<string, unknown>): S => ({
    q: typeof s.q === "string" ? s.q.slice(0, 80) : undefined,
    id: typeof s.id === "string" && /^[0-9a-f-]{36}$/.test(s.id) ? s.id : undefined,
    branch: typeof s.branch === "string" && /^[0-9a-f-]{36}$/.test(s.branch) ? s.branch : undefined,
  }),
  component: Page,
});

function Page() {
  const { q, id, branch } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return <ShipmentList mode="bookings" initialSearch={q} initialBranch={branch} openId={id} setOpenId={(next) => navigate({ search: (s: S) => ({ ...s, id: next }) })} />;
}
