import PublicPortalLoader from "@/components/public/PublicPortalLoader";

/**
 * Página de cada barbearia cliente: /c/<cliente> (ex.: /c/peaky-blinders), com a escolha da unidade.
 * No build estático é gerado um único HTML (/c/_) e o firebase.json reescreve /c/** para ele.
 */
export function generateStaticParams() {
  return [{ client: "_" }];
}

export default function ClientPage() {
  return <PublicPortalLoader mode="brand" />;
}
