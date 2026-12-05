import AppSidebar from "@/components/app-sidebar";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="app-layout"><AppSidebar/><div className="app-main">{children}</div></div>;
}
