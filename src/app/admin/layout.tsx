import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { exigirAdmin } from "@/lib/admin";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await exigirAdmin(); // o middleware já exige login; aqui exige ser o dono do sistema
  return (
    <>
      <SiteHeader />
      <main className="wrap">
        <nav style={{ display: "flex", gap: 16, marginBottom: 16 }}>
          <Link href="/admin/assinantes">Assinantes</Link>
          <Link href="/admin/afiliados">Afiliados</Link>
        </nav>
        {children}
      </main>
    </>
  );
}
