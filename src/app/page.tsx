import type { Metadata } from "next";
import BarberProLanding from "@/components/marketing/BarberProLanding";

export const metadata: Metadata = {
  title: "BarberPro • Sistema completo para barbearias",
  description:
    "Site de agendamento com a sua marca, agenda, clientes, caixa, despesas e campanhas para Instagram — para uma ou várias unidades."
};

/** Vitrine do BarberPro para novas barbearias. Os clientes ficam em /c/<cliente>. */
export default function HomePage() {
  return <BarberProLanding />;
}
