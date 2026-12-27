import Link from "next/link";
import { aiEnabled } from "@/lib/petlove-ai";
import { Nav } from "../../nav";
import { PetloveImport } from "./petlove-import";

export default async function PetlovePage({ searchParams }: PageProps<"/financeiro/petlove">) {
  const sp = await searchParams;
  const [ty, tm] = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).split("-").map(Number);
  const year = Number(sp.ano) >= 2000 && Number(sp.ano) <= 2100 ? Number(sp.ano) : ty;
  const month = Number(sp.mes) >= 1 && Number(sp.mes) <= 12 ? Number(sp.mes) : tm;

  return (
    <>
      <Nav />
      <main className="page narrow">
        <Link href={`/financeiro?ano=${year}&mes=${month}`} className="muted small">← Financeiro</Link>
        <h1>Importar do Petlove</h1>
        <p className="muted small">
          No Petlove, abra cada reserva em Reservas → Detalhes, tire print da parte com “Total a receber” e envie aqui
          (pode mandar vários). A tela Financeiro do Petlove só mostra o total desde o início, sem separar por mês.
          {aiEnabled()
            ? " O app lê os valores; confira e corrija antes de salvar."
            : " A leitura automática está desligada: digite os valores do print."}
          {" "}Importar de novo a mesma reserva (mesmo código) ou o mesmo período substitui, não soma duas vezes.
        </p>
        <PetloveImport aiEnabled={aiEnabled()} defaultYear={year} defaultMonth={month} />
      </main>
    </>
  );
}
