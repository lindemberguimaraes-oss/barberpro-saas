import PublicPortalLoader from "@/components/public/PublicPortalLoader";

/**
 * No build estático (Firebase Hosting) é gerado um único HTML (/u/_) e o firebase.json
 * reescreve /u/** para ele; o slug real é lido da URL no navegador.
 * No modo servidor (VPS), qualquer slug continua sendo renderizado sob demanda.
 */
export function generateStaticParams() {
  return [{ slug: "_" }];
}

export default function BranchBookingPage() {
  return <PublicPortalLoader mode="branch" />;
}
