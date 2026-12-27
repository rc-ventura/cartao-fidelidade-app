"use client";

import { useState } from "react";
import { centsToInput, formatBRL, nightsBetween, previewStay, stayUnits, type CountModeLike } from "@/lib/pricing";
import { addStay } from "./actions";

type Props = {
  clientId: string;
  today: string;
  defaultPets: number;
  mode: CountModeLike;
  nightsPerReward: number;
  rateCents: number; // valor da diária (Ajustes); 0 = não definido
  canCharge: boolean; // Mercado Pago configurado
  history: { check_in: string; nights: number }[];
};

/** Formulário de nova hospedagem com a calculadora: mostra diárias, grátis e o preço antes de salvar. */
export function StayForm({ clientId, today, defaultPets, mode, nightsPerReward, rateCents, canCharge, history }: Props) {
  const [checkIn, setCheckIn] = useState(today);
  const [checkOut, setCheckOut] = useState("");
  const [pets, setPets] = useState(defaultPets);
  const [custom, setCustom] = useState<string | null>(null); // valor digitado à mão (null = segue a calculadora)

  const nights = nightsBetween(checkIn, checkOut);
  const units = stayUnits(nights, pets, mode);
  const { free, paid } = nights > 0 ? previewStay(history, { check_in: checkIn, units }, nightsPerReward) : { free: 0, paid: 0 };
  const price = paid * rateCents;
  const calculated = nights > 0 && rateCents > 0 ? centsToInput(price) : "";
  const before = history.some((h) => h.check_in.slice(0, 10) > checkIn);

  return (
    <form action={addStay} className="form grid" onSubmit={() => setCustom(null)}>
      <input type="hidden" name="client_id" value={clientId} />
      <label>
        Entrada
        <input type="date" name="check_in" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
      </label>
      <label>
        Saída
        <input type="date" name="check_out" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
      </label>
      <label>
        Pets
        <input
          type="number" name="pets_count" min={1} max={10} value={pets}
          onChange={(e) => setPets(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
        />
      </label>
      <label>
        Valor (R$)
        <input
          name="amount" inputMode="decimal" placeholder={rateCents > 0 ? "0,00" : "opcional"}
          value={custom ?? calculated}
          onChange={(e) => setCustom(e.target.value)}
        />
      </label>

      <div className="full calc" aria-live="polite" data-testid="calculadora">
        {nights > 0 ? (
          <>
            <span>
              {nights} {nights === 1 ? "noite" : "noites"}
              {mode === "pet" && pets > 1 ? ` × ${pets} pets` : ""} = <strong>{units} {units === 1 ? "diária" : "diárias"}</strong>
            </span>
            {free > 0 && <span className="chip gift">🎁 {free} grátis</span>}
            {rateCents > 0 ? (
              <span>
                {paid} × {formatBRL(rateCents)} = <strong className="calc-total">{formatBRL(price)}</strong>
              </span>
            ) : (
              <span className="muted small">Defina o valor da diária em Ajustes para calcular o preço.</span>
            )}
            {custom !== null && custom !== calculated && (
              <button type="button" className="link" onClick={() => setCustom(null)}>usar o calculado</button>
            )}
            {before && <span className="muted small">Data antes de outra hospedagem: o histórico será recalculado.</span>}
          </>
        ) : (
          <span className="muted small">Escolha a saída para ver o preço.</span>
        )}
      </div>

      <label className="full">
        Observação
        <input name="notes" placeholder="opcional" />
      </label>
      {canCharge && (
        <label className="inline full">
          <input type="checkbox" name="charge" defaultChecked /> Cobrar pelo app (Pix ou cartão)
        </label>
      )}
      <button className="primary full">Registrar</button>
    </form>
  );
}
