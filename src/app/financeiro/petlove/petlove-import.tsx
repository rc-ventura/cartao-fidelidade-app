"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { MONTHS_FULL } from "@/lib/finance";
import { centsToInput, formatBRL, parseBRL } from "@/lib/pricing";
import { readPetlove, savePetloveBooking, savePetloveReport } from "../../actions";

type Status = "reading" | "ready" | "saving" | "saved";
type Draft = {
  key: number;
  preview: string | null;
  status: Status;
  message: string | null; // erro ou aviso
  type: "booking" | "period"; // uma reserva (print dos Detalhes) ou o resumo de um mês/ano
  code: string;
  checkIn: string;
  nights: string;
  pets: string;
  kind: "month" | "year";
  year: string;
  month: string;
  net: string;
  gross: string;
  fees: string;
  services: string;
  notes: string;
};

/** Diminui o print (lado maior 1600 px, JPEG) antes de enviar: sobe rápido e cabe no limite. */
async function shrink(file: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

let seq = 0;

export function PetloveImport({ aiEnabled, defaultYear, defaultMonth }: { aiEnabled: boolean; defaultYear: number; defaultMonth: number }) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [, startTransition] = useTransition();

  const blank = (preview: string | null, status: Status, message: string | null = null): Draft => ({
    key: ++seq, preview, status, message, type: "booking", code: "", checkIn: "", nights: "", pets: "", kind: "month",
    year: String(defaultYear), month: String(defaultMonth), net: "", gross: "", fees: "", services: "", notes: "",
  });
  const patch = (key: number, p: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));

  async function onFiles(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      const d = blank(URL.createObjectURL(file), aiEnabled ? "reading" : "ready");
      setDrafts((ds) => [...ds, d]);
      if (!aiEnabled) continue;
      const form = new FormData();
      form.append("image", await shrink(file), "print.jpg");
      try {
        const res = await readPetlove(form);
        if (!res.ok) {
          patch(d.key, { status: "ready", message: res.error });
          continue;
        }
        const r = res.draft;
        if (r.type === "booking") {
          patch(d.key, {
            status: "ready",
            type: "booking",
            code: r.code,
            checkIn: r.check_in ?? "",
            nights: r.nights != null ? String(r.nights) : "",
            pets: r.pets_count != null ? String(r.pets_count) : "",
            net: centsToInput(r.net_cents),
            gross: centsToInput(r.gross_cents),
            notes: r.notes,
            message: r.pending
              ? "Atenção: é um pedido ainda não aceito. Só salve se você aceitou."
              : "Confira os valores e o ano da entrada (o Petlove não mostra o ano).",
          });
          continue;
        }
        patch(d.key, {
          type: "period",
          status: "ready",
          kind: r.period_kind,
          year: r.year ? String(r.year) : String(defaultYear),
          month: r.month ? String(r.month) : String(defaultMonth),
          net: centsToInput(r.net_cents),
          gross: centsToInput(r.gross_cents),
          fees: centsToInput(r.fees_cents),
          services: r.services_count != null ? String(r.services_count) : "",
          notes: r.notes,
          message: r.net_cents === null ? "Não achei o valor recebido: digite." : "Confira os valores antes de salvar.",
        });
      } catch {
        patch(d.key, { status: "ready", message: "Não foi possível ler o print. Digite os valores." });
      }
    }
  }

  function save(d: Draft) {
    const net = parseBRL(d.net);
    if (net === null) return patch(d.key, { message: "Informe quanto você recebeu." });
    patch(d.key, { status: "saving", message: null });
    startTransition(async () => {
      if (d.type === "booking") {
        const res = await savePetloveBooking({
          code: d.code,
          check_in: d.checkIn,
          nights: d.nights.trim() ? Number(d.nights) : null,
          pets_count: d.pets.trim() ? Number(d.pets) : null,
          gross_cents: parseBRL(d.gross),
          net_cents: net,
          notes: d.notes,
        });
        if (!res.ok) return patch(d.key, { status: "ready", message: res.error });
        const [y, m] = d.checkIn.split("-");
        return patch(d.key, {
          status: "saved",
          message: `${res.replaced ? "Substituída" : "Salva"} ✓ reserva ${d.code} (${MONTHS_FULL[Number(m) - 1]} de ${y}): ${formatBRL(net)}`,
        });
      }
      const res = await savePetloveReport({
        period_kind: d.kind,
        year: Number(d.year),
        month: d.kind === "month" ? Number(d.month) : null,
        net_cents: net,
        gross_cents: parseBRL(d.gross),
        fees_cents: parseBRL(d.fees),
        services_count: d.services.trim() ? Number(d.services) : null,
        notes: d.notes,
      });
      if (!res.ok) patch(d.key, { status: "ready", message: res.error });
      else
        patch(d.key, {
          status: "saved",
          message: `${res.replaced ? "Substituído" : "Salvo"} ✓ ${d.kind === "year" ? `ano ${d.year}` : `${MONTHS_FULL[Number(d.month) - 1]} de ${d.year}`}: ${formatBRL(net)}`,
        });
    });
  }

  return (
    <>
      <section className="card form">
        <label className="upload">
          {aiEnabled ? "Escolher prints" : "Anexar print (opcional)"}
          <input type="file" accept="image/*" multiple onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
        </label>
        <button type="button" className="button" onClick={() => setDrafts((ds) => [...ds, blank(null, "ready")])}>
          Digitar valores
        </button>
      </section>

      {drafts.map((d) => (
        <section key={d.key} className="card petlove-draft" aria-busy={d.status === "reading" || d.status === "saving"}>
          {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
          {d.preview && <img src={d.preview} alt="Print do Petlove" className="print-thumb" />}
          {d.status === "reading" ? (
            <p className="muted">Lendo o print…</p>
          ) : d.status === "saved" ? (
            <p className="notice">{d.message}</p>
          ) : (
            <form className="form" onSubmit={(e) => { e.preventDefault(); save(d); }}>
              {d.message && <p className="muted small">{d.message}</p>}
              <fieldset>
                <legend>Tipo</legend>
                <label className="inline">
                  <input type="radio" checked={d.type === "booking"} onChange={() => patch(d.key, { type: "booking" })} /> Uma reserva
                </label>
                <label className="inline">
                  <input type="radio" checked={d.type === "period"} onChange={() => patch(d.key, { type: "period" })} /> Resumo do período
                </label>
              </fieldset>
              {d.type === "booking" ? (
              <div className="grid">
                <label>
                  Código da reserva
                  <input required maxLength={40} placeholder="#ABC123" value={d.code} onChange={(e) => patch(d.key, { code: e.target.value })} />
                </label>
                <label>
                  Entrada
                  <input type="date" required value={d.checkIn} onChange={(e) => patch(d.key, { checkIn: e.target.value })} />
                </label>
                <label className="full">
                  Total a receber (R$)
                  <input inputMode="decimal" required value={d.net} onChange={(e) => patch(d.key, { net: e.target.value })} />
                </label>
                <label className="full">
                  Total da hospedagem (R$)
                  <input inputMode="decimal" placeholder="opcional" value={d.gross} onChange={(e) => patch(d.key, { gross: e.target.value })} />
                </label>
                <label>
                  Noites
                  <input type="number" min={0} max={365} placeholder="opcional" value={d.nights} onChange={(e) => patch(d.key, { nights: e.target.value })} />
                </label>
                <label>
                  Pets
                  <input type="number" min={1} max={20} placeholder="opcional" value={d.pets} onChange={(e) => patch(d.key, { pets: e.target.value })} />
                </label>
              </div>
              ) : (
              <>
              <fieldset>
                <legend>Período</legend>
                <label className="inline">
                  <input type="radio" checked={d.kind === "month"} onChange={() => patch(d.key, { kind: "month" })} /> Mês
                </label>
                <label className="inline">
                  <input type="radio" checked={d.kind === "year"} onChange={() => patch(d.key, { kind: "year" })} /> Ano inteiro
                </label>
              </fieldset>
              <div className="grid">
                {d.kind === "month" && (
                  <label>
                    Mês
                    <select value={d.month} onChange={(e) => patch(d.key, { month: e.target.value })}>
                      {MONTHS_FULL.map((name, i) => <option key={i} value={i + 1}>{name}</option>)}
                    </select>
                  </label>
                )}
                <label>
                  Ano
                  <input type="number" min={2000} max={2100} value={d.year} onChange={(e) => patch(d.key, { year: e.target.value })} />
                </label>
                <label className="full">
                  Recebido (líquido, R$)
                  <input inputMode="decimal" required value={d.net} onChange={(e) => patch(d.key, { net: e.target.value })} />
                </label>
                <label>
                  Bruto (R$)
                  <input inputMode="decimal" placeholder="opcional" value={d.gross} onChange={(e) => patch(d.key, { gross: e.target.value })} />
                </label>
                <label>
                  Taxas (R$)
                  <input inputMode="decimal" placeholder="opcional" value={d.fees} onChange={(e) => patch(d.key, { fees: e.target.value })} />
                </label>
                <label>
                  Serviços
                  <input type="number" min={0} placeholder="opcional" value={d.services} onChange={(e) => patch(d.key, { services: e.target.value })} />
                </label>
              </div>
              </>
              )}
              <div className="row between">
                <button type="button" className="link danger" onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>descartar</button>
                <button className="primary" disabled={d.status === "saving"}>{d.status === "saving" ? "Salvando…" : "Salvar"}</button>
              </div>
            </form>
          )}
        </section>
      ))}

      {drafts.some((d) => d.status === "saved") && (
        <p className="center"><Link href={`/financeiro?ano=${defaultYear}&mes=${defaultMonth}`} className="button primary">Ver Financeiro</Link></p>
      )}
    </>
  );
}
