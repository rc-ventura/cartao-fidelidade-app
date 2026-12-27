import { createClient } from "../../actions";
import { ErrorBanner, Header, TabBar } from "../../nav";

export default async function NewClient({ searchParams }: PageProps<"/clientes/novo">) {
  const { erro } = await searchParams;
  return (
    <>
      <Header title="Novo cliente" back={{ href: "/", label: "Clientes" }} />
      <main className="page narrow">
        <ErrorBanner message={erro as string | undefined} />
        <form action={createClient} className="card form">
          <label>
            Nome do tutor
            <input name="name" required />
          </label>
          <label>
            WhatsApp (com DDD)
            <input name="phone" inputMode="tel" placeholder="11 98765-4321" />
          </label>
          <label>
            Pets (separados por vírgula)
            <input name="pets" placeholder="Thor, Mel" />
          </label>
          <label>
            Observações
            <textarea name="notes" rows={2} />
          </label>
          <button className="primary">Salvar</button>
        </form>
      </main>
      <TabBar active="clientes" />
    </>
  );
}
