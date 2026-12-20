import SiteHeader from "@/components/SiteHeader";

export default function AfiliadoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="wrap">{children}</main>
    </>
  );
}
