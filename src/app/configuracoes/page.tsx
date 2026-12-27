import { supabaseServer } from "@/lib/supabase";
import { centsToInput } from "@/lib/pricing";
import { saveSettings } from "../actions";
import { ErrorBanner, Header, TabBar } from "../nav";

export default async function SettingsPage({ searchParams }: PageProps<"/configuracoes">) {
  const { erro, ok } = await searchParams;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("settings").select("*").maybeSingle();
  const s = data ?? { nights_per_reward: 7, count_mode: "pet", business_name: "Hospedagem Pet", daily_rate_cents: 0 };

  return (
    <>
      <Header title="Ajustes" back={{ href: "/mais", label: "Mais" }} />
      <main className="page narrow">
        <ErrorBanner message={erro as string | undefined} />
        {ok && <p className="notice">Salvo ✓</p>}
        <form action={saveSettings} className="card form">
          <label>
            Nome que aparece no cartão
            <input name="business_name" defaultValue={s.business_name} />
          </label>
          <label>
            Valor da diária (R$)
            <input
              name="daily_rate" inputMode="decimal" placeholder="ex.: 80,00"
              defaultValue={s.daily_rate_cents ? centsToInput(s.daily_rate_cents) : ""}
            />
            <span className="small">A calculadora usa este valor ao registrar a hospedagem (diárias grátis não são cobradas).</span>
          </label>
          <label>
            Diárias pagas até a próxima ser grátis
            <input name="nights_per_reward" type="number" min={1} defaultValue={s.nights_per_reward} />
          </label>
          <fieldset>
            <legend>Como contar a diária</legend>
            <label className="inline">
              <input type="radio" name="count_mode" value="pet" defaultChecked={s.count_mode !== "stay"} />
              Por pet (padrão): 1 noite com 2 pets = 2 diárias
            </label>
            <label className="inline">
              <input type="radio" name="count_mode" value="stay" defaultChecked={s.count_mode === "stay"} />
              Por estadia: 1 noite = 1 diária, não importa quantos pets
            </label>
          </fieldset>
          <p className="muted small">
            Depois das diárias pagas, a seguinte é grátis automaticamente (com 7: a 8ª). Mudanças valem para todo o histórico.
          </p>
          <button className="primary">Salvar</button>
        </form>
      </main>
      <TabBar active="mais" />
    </>
  );
}
