import type { Metadata } from "next";
import ClientsDirectory from "@/components/marketing/ClientsDirectory";

export const metadata: Metadata = {
  title: "Barbearias • BarberPro",
  description: "Barbearias que usam o BarberPro: escolha a barbearia e a unidade para agendar."
};

export default function BarbeariasPage() {
  return <ClientsDirectory />;
}
