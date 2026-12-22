import { messages } from "@/lib/i18n";
import { listPublicBranches } from "@/modules/catalog/service";
import { requireLocale } from "@/lib/i18n/server";

export default async function BranchesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: value } = await params;
  const locale = requireLocale(value);
  const t = messages[locale];
  const branches = await listPublicBranches();
  return (
    <main className="content-page">
      <p className="eyebrow">{t.brand}</p>
      <h1>{t.branchesTitle}</h1>
      <div className="content-copy"><p>{t.branchesBody}</p></div>
      {branches.length ? branches.map((branch) => (
        <section className="branch-card" key={branch.id}>
          <h2>{branch.name}</h2>
          {branch.address && <p>{branch.address}</p>}
        </section>
      )) : <p className="content-copy">{t.noBranches}</p>}
      <a className="button button-dark map-button" href="https://maps.app.goo.gl/WZc7irFvdxL43WUA7?g_st=ic" target="_blank" rel="noreferrer">{t.openMap}</a>
      <p className="content-copy"><a href="https://wa.me/213772945254">WhatsApp · 0772945254</a></p>
    </main>
  );
}
