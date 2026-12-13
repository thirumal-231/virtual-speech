import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { Toaster } from "@/components/ui/sonner";

export default function DashboardLayout({ children }) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <DashboardSidebar />
      <div className="min-w-0 flex-1">{children}</div>
      <Toaster position="bottom-right" />
    </div>
  );
}
