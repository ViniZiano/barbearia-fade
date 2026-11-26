"use client";
import { useUnsavedChanges } from "./use-unsaved-changes";
import { usePrivateMoney } from "./privacy";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, Save, ArrowRight, Check, Info } from "lucide-react";
import type { Row, Snapshot } from "@/lib/types";

import { clock, dayKey, localDate } from "@/lib/time";
import { api, Field, Empty, download } from "./shared";
export const amount = (value: FormDataEntryValue | null) => {
  const s = String(value || "0").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s))
    throw new Error("Informe um valor com até duas casas decimais.");
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};
const minute = (value: FormDataEntryValue | null) => {
  const [h, m] = String(value).split(":").map(Number);
  return h * 60 + m;
};
const hm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export function PaymentMethod() {
  return (
    <Field label="Forma de pagamento">
      <select name="method" defaultValue="pix">
        <option value="pix">Pix</option>
        <option value="cash">Dinheiro</option>
        <option value="debit">Cartão de débito</option>
        <option value="credit">Cartão de crédito</option>
        <option value="other">Outro</option>
      </select>
    </Field>
  );
}
export function ActionForm({
  type,
  value: v = {},
  data,
  save,
}: {
  type: string;
  value?: Row;
  data: Snapshot;
  save: (a: string, p: Row) => Promise<void>;
}) {
  const money = usePrivateMoney();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [date, setDate] = useState(v.start_at ? dayKey(v.start_at) : data.today),
    [slots, setSlots] = useState<string[]>([]),
    [start, setStart] = useState(""),
    [qr, setQr] = useState(""),
    [copied, setCopied] = useState(false);
  const key = useRef(crypto.randomUUID());
  const url =
    typeof window === "undefined" ? "" : `${window.location.origin}/agendar`;
  useEffect(() => {
    if (type === "link")
      QRCode.toDataURL(url, {
        width: 320,
        margin: 2,
        color: { dark: "#171816", light: "#ffffff" },
      }).then(setQr);
    if (type === "reschedule") {
      const ids = (v.services || []).map((s: Row) => s.service_id || s.id);
      api(`slots?date=${date}&services=${ids.join(",")}&exclude=${v.id}`)
        .then((r) => {
          setSlots(r.slots);
          setStart("");
        })
        .catch((e) => setError(e.message));
    }
  }, [date, type, url, v]);
  if (type === "link")
    return (
      <div className="link-form">
        <p>Use na bio do Instagram, no WhatsApp ou no balcão da barbearia.</p>
        {qr && (
          <img
            src={qr}
            alt="QR code do endereço de agendamento desta aplicação"
            width={240}
            height={240}
          />
        )}
        <code>{url}</code>
        <button
          className="btn primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setError("Não foi possível copiar. Selecione o endereço acima.");
            }
          }}
        >
          {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
          {copied ? "Link copiado" : "Copiar link"}
        </button>
        <a className="btn" href={qr} download="fade-agendamento.png">
          <Download size={16} />
          Baixar QR code
        </a>
        {error && <p className="error">{error}</p>}
      </div>
    );
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) || "");
    try {
      let payload: Row = {},
        action = type;
      if (type === "customer") {
        action = v.id ? "customer.update" : "customer";
        payload = {
          ...(v.id ? { id: v.id } : {}),
          name: text("name"),
          phone: text("phone"),
          email: text("email"),
          notes: text("notes"),
          communication: f.has("communication"),
        };
      }
      if (type === "service")
        payload = {
          ...(v.id ? { id: v.id } : {}),
          name: text("name"),
          description: text("description"),
          price: amount(f.get("price")),
          duration: Number(f.get("duration")),
          preparation: Number(f.get("preparation")),
          category: text("category"),
          active: f.has("active"),
        };
      if (type === "payment")
        payload = {
          id: v.id,
          amount: amount(f.get("amount")),
          method: text("method"),
          key: key.current,
        };
      if (type === "expense")
        payload = {
          description: text("description"),
          category: text("category"),
          amount: amount(f.get("amount")),
          date: text("date"),
          method: text("method"),
          notes: text("notes"),
        };
      if (type === "block")
        payload = {
          start: localDate(
            text("date"),
            minute(f.get("start")),
            data.settings.timezone,
          ).toISOString(),
          end: localDate(
            text("endDate"),
            minute(f.get("end")),
            data.settings.timezone,
          ).toISOString(),
          reason: text("reason"),
        };
      if (type === "reschedule") {
        action = "appointment.reschedule";
        payload = { id: v.id, start };
      }
      if (type === "notes") {
        action = "appointment.notes";
        payload = { id: v.id, notes: text("notes") };
      }
      if (type === "discount") {
        action = "discount";
        payload = {
          id: v.id,
          discount: amount(f.get("discount")),
          reason: text("reason"),
        };
      }
      if (type === "adjustment") {
        action = "cash.adjust";
        payload = {
          id: v.id,
          amount:
            amount(f.get("amount")) *
            (text("direction") === "negative" ? -1 : 1),
          reason: text("reason"),
        };
      }
      if (type === "cash")
        payload = {
          date: text("date"),
          opening: amount(f.get("opening")),
          withdrawals: amount(f.get("withdrawals")),
          counted: amount(f.get("counted")),
          notes: text("notes"),
        };
      await save(action, payload);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="action-form" onSubmit={submit}>
      {type === "customer" && (
        <>
          <Field label="Nome completo">
            <input
              name="name"
              defaultValue={v.name}
              minLength={2}
              maxLength={100}
              required
              placeholder="Como o cliente se chama?"
              autoComplete="name"
            />
          </Field>
          <div className="form-grid">
            <Field label="WhatsApp com DDD">
              <input
                name="phone"
                defaultValue={v.phone}
                type="tel"
                required
                placeholder="(11) 99999-9999"
                autoComplete="tel"
              />
            </Field>
            <Field label="E-mail (opcional)">
              <input
                name="email"
                defaultValue={v.email || ""}
                type="email"
                autoComplete="email"
                placeholder="cliente@email.com"
              />
            </Field>
          </div>
          <Field label="Observações profissionais">
            <textarea
              name="notes"
              defaultValue={v.notes}
              maxLength={1000}
              placeholder="Preferências de corte e informações de atendimento."
            />
          </Field>
          <label className="checkbox">
            <input
              name="communication"
              type="checkbox"
              defaultChecked={v.communication || false}
            />
            Cliente autorizou contato sobre novidades e vagas.
          </label>
        </>
      )}
      {type === "service" && (
        <>
          <Field label="Nome do serviço">
            <input
              name="name"
              defaultValue={v.name}
              minLength={2}
              maxLength={100}
              required
            />
          </Field>
          <Field label="Descrição">
            <textarea
              name="description"
              defaultValue={v.description}
              maxLength={500}
            />
          </Field>
          <div className="form-grid">
            <Field label="Preço (R$)">
              <input
                name="price"
                inputMode="decimal"
                defaultValue={((v.price || 0) / 100).toFixed(2)}
                required
              />
            </Field>
            <Field label="Categoria">
              <select name="category" defaultValue={v.category || "Corte"}>
                {[
                  "Corte",
                  "Barba",
                  "Acabamento",
                  "Adicional",
                  "Tratamento",
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Duração (minutos)">
              <input
                name="duration"
                type="number"
                min={5}
                max={480}
                defaultValue={v.duration || 30}
                required
              />
            </Field>
            <Field label="Preparo / limpeza (minutos)">
              <input
                name="preparation"
                type="number"
                min={0}
                max={120}
                defaultValue={v.preparation ?? 5}
                required
              />
            </Field>
          </div>
          <label className="checkbox">
            <input
              name="active"
              type="checkbox"
              defaultChecked={v.active ?? true}
            />
            Disponível para novos agendamentos
          </label>
          <p className="info-note">
            <Info size={16} />
            Alterações de preço preservam os valores contratados em reservas
            anteriores.
          </p>
        </>
      )}
      {type === "payment" && (
        <>
          <p>
            Atendimento de <b>{v.customer_name}</b>. Saldo:{" "}
            <b>{money(v.total - v.discount - v.paid)}</b>.
          </p>
          <Field label="Valor recebido (R$)">
            <input
              name="amount"
              inputMode="decimal"
              defaultValue={((v.total - v.discount - v.paid) / 100).toFixed(2)}
              required
            />
          </Field>
          <PaymentMethod />
          <p className="info-note">
            <Info size={17} />
            Registro manual. Confirme o recebimento antes de salvar. Não há
            conciliação automática com bancos.
          </p>
        </>
      )}
      {type === "expense" && (
        <>
          <Field label="Descrição">
            <input
              name="description"
              minLength={2}
              maxLength={200}
              required
              placeholder="Ex.: compra de lâminas"
            />
          </Field>
          <div className="form-grid">
            <Field label="Categoria">
              <select name="category">
                {[
                  "Materiais",
                  "Produtos",
                  "Aluguel",
                  "Água",
                  "Energia",
                  "Internet",
                  "Equipamentos",
                  "Divulgação",
                  "Outros",
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Valor (R$)">
              <input
                name="amount"
                inputMode="decimal"
                required
                placeholder="0,00"
              />
            </Field>
            <Field label="Data da despesa">
              <input
                name="date"
                type="date"
                defaultValue={v.date || data.today}
                required
              />
            </Field>
            <PaymentMethod />
          </div>
          <Field label="Observações">
            <textarea name="notes" maxLength={1000} />
          </Field>
        </>
      )}
      {type === "block" && (
        <>
          <p className="muted">
            O bloqueio ocupa a agenda do profissional. Reservas existentes
            precisam ser resolvidas antes.
          </p>
          <div className="form-grid">
            <Field label="Data inicial">
              <input name="date" type="date" defaultValue={date} required />
            </Field>
            <Field label="Horário inicial">
              <input name="start" type="time" defaultValue="12:00" required />
            </Field>
            <Field label="Data final">
              <input name="endDate" type="date" defaultValue={date} required />
            </Field>
            <Field label="Horário final">
              <input name="end" type="time" defaultValue="13:00" required />
            </Field>
          </div>
          <Field label="Motivo">
            <input
              name="reason"
              minLength={2}
              maxLength={200}
              placeholder="Almoço, compromisso ou férias"
              required
            />
          </Field>
          {data.blocks.length > 0 && (
            <div className="existing-blocks">
              <h3>Bloqueios registrados</h3>
              {data.blocks.map((b) => (
                <div key={b.id}>
                  <span>
                    {b.reason}
                    <small>
                      {new Date(b.start_at).toLocaleString("pt-BR")} —{" "}
                      {new Date(b.end_at).toLocaleString("pt-BR")}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="text-link danger"
                    disabled={busy}
                    onClick={async () => {
                      if (!confirm("Remover este bloqueio?")) return;
                      setBusy(true);
                      try {
                        await save("unblock", { id: b.id });
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Remover
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {type === "reschedule" && (
        <>
          <p>
            Escolha um novo início para <b>{v.customer_name}</b>. O preço
            contratado será preservado.
          </p>
          <Field label="Nova data">
            <input
              type="date"
              min={data.today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <div className="slot-list">
            {slots.map((s) => (
              <button
                type="button"
                className={`slot ${start === s ? "selected" : ""}`}
                key={s}
                onClick={() => setStart(s)}
              >
                {clock(s)}
              </button>
            ))}
          </div>
          {!slots.length && (
            <Empty
              title="Sem horários para esta data."
              text="Escolha outro dia."
            />
          )}
        </>
      )}
      {type === "notes" && (
        <Field label="Observações do atendimento">
          <textarea name="notes" defaultValue={v.notes} maxLength={1000} />
        </Field>
      )}
      {type === "cash" && <CashFields data={data} />}
      {type === "discount" && (
        <>
          <p>
            Valor original: {money(v.total)}. Recebido: {money(v.paid)}.
          </p>
          <Field label="Desconto total (R$)">
            <input
              name="discount"
              inputMode="decimal"
              defaultValue={((v.discount || 0) / 100).toFixed(2)}
              required
            />
          </Field>
          <Field label="Motivo do desconto">
            <textarea name="reason" minLength={3} maxLength={300} required />
          </Field>
          <p className="footnote">
            O valor original contratado é preservado. Toda alteração de desconto
            é auditada.
          </p>
        </>
      )}
      {type === "adjustment" && (
        <>
          <p>
            Correção do fechamento de {String(v.date).slice(0, 10)}. O registro
            original será preservado.
          </p>
          <Field label="Tipo de correção">
            <select name="direction">
              <option value="positive">Acréscimo na conferência</option>
              <option value="negative">Redução na conferência</option>
            </select>
          </Field>
          <Field label="Valor do ajuste (R$)">
            <input
              name="amount"
              inputMode="decimal"
              required
              placeholder="0,00"
            />
          </Field>
          <Field label="Justificativa">
            <textarea name="reason" minLength={3} maxLength={300} required />
          </Field>
          <p className="info-note">
            O ajuste documenta uma correção na conferência do caixa fechado.
            Receitas, despesas e movimentações bancárias são registradas
            separadamente.
          </p>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="form-footer">
        <span>Salvo com rastreabilidade.</span>
        <button
          className="btn primary"
          disabled={busy || (type === "reschedule" && !start)}
          type="submit"
        >
          {busy
            ? "Salvando…"
            : type === "cash"
              ? "Confirmar fechamento"
              : "Salvar registro"}
          <Check size={16} />
        </button>
      </div>
    </form>
  );
}
function CashFields({ data }: { data: Snapshot }) {
  const money = usePrivateMoney();
  const [date, setDate] = useState(data.today),
    [opening, setOpening] = useState("0"),
    [withdrawals, setWithdrawals] = useState("0");
  const pays = data.payments.filter((p) => dayKey(p.received_at) === date);
  const refunds = ((data as unknown as Row).refunds || []).filter(
    (r: Row) => dayKey(r.created_at) === date,
  );
  const cashIn = pays
      .filter((p) => p.method === "cash")
      .reduce((n, p) => n + p.amount, 0),
    cashRefunds = refunds
      .filter(
        (r: Row) =>
          data.payments.find((p) => p.id === r.payment_id)?.method === "cash",
      )
      .reduce((n: number, r: Row) => n + r.amount, 0),
    expenses = data.expenses
      .filter(
        (e) => String(e.date).slice(0, 10) === date && e.method === "cash",
      )
      .reduce((n, e) => n + e.amount, 0);
  let expected = 0;
  try {
    expected =
      amount(opening as unknown as FormDataEntryValue) +
      cashIn -
      cashRefunds -
      expenses -
      amount(withdrawals as unknown as FormDataEntryValue);
  } catch {}
  return (
    <>
      <Field label="Data do caixa">
        <input
          name="date"
          type="date"
          max={data.today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
        />
      </Field>
      <div className="cash-methods">
        {["pix", "cash", "debit", "credit", "other"].map((m) => (
          <div key={m}>
            <span>
              {
                {
                  pix: "Pix",
                  cash: "Dinheiro",
                  debit: "Débito",
                  credit: "Crédito",
                  other: "Outros",
                }[m]
              }
            </span>
            <b>
              {money(
                pays
                  .filter((p) => p.method === m)
                  .reduce((n, p) => n + p.amount, 0),
              )}
            </b>
          </div>
        ))}
      </div>
      <div className="form-grid">
        <Field label="Saldo inicial em dinheiro (R$)">
          <input
            name="opening"
            inputMode="decimal"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            required
          />
        </Field>
        <Field label="Sangrias em dinheiro (R$)">
          <input
            name="withdrawals"
            inputMode="decimal"
            value={withdrawals}
            onChange={(e) => setWithdrawals(e.target.value)}
            required
          />
        </Field>
      </div>
      <div className="cash-expected">
        <span>Dinheiro esperado</span>
        <strong>{money(expected)}</strong>
        <small>
          Saldo inicial + entradas − estornos − despesas em dinheiro − sangrias
        </small>
      </div>
      <Field label="Dinheiro contado (R$)">
        <input name="counted" inputMode="decimal" required placeholder="0,00" />
      </Field>
      <Field label="Justificativa / observações">
        <textarea
          name="notes"
          maxLength={1000}
          placeholder="Obrigatória se houver diferença no caixa."
        />
      </Field>
      <p className="info-note">
        O fechamento é preservado. Após fechar, não será possível registrar
        novas movimentações nesse dia.
      </p>
    </>
  );
}
export function SettingsForm({
  data,
  save,
}: {
  data: Snapshot;
  save: (p: Row) => Promise<void>;
}) {
  const s = data.settings;
  const unsaved = useUnsavedChanges();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSuccess(false);
    const f = new FormData(e.currentTarget),
      text = (k: string) => String(f.get(k) || "");
    try {
      await save({
        ...s,
        name: text("name"),
        professional: text("professional"),
        phone: text("phone"),
        address: text("address"),
        timezone: text("timezone"),
        opening: minute(f.get("opening")),
        closing: minute(f.get("closing")),
        breakStart: minute(f.get("breakStart")),
        breakEnd: minute(f.get("breakEnd")),
        closedDays: f.getAll("closedDays").map(Number),
        slotStep: Number(f.get("slotStep")),
        minNotice: Number(f.get("minNotice")),
        horizon: Number(f.get("horizon")),
        cancellationHours: Number(f.get("cancellationHours")),
        requireConfirmation: f.has("requireConfirmation"),
        monthlyGoal: amount(f.get("monthlyGoal")),
        loyaltyVisits: Number(f.get("loyaltyVisits")),
        loyaltyBenefit: text("loyaltyBenefit"),
      });
      unsaved.markSaved();
      setSuccess(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="settings-form"
      onSubmit={submit}
      onChange={unsaved.markDirty}
    >
      <fieldset disabled={busy} className="form-controls">
        <section className="panel settings-section">
          <div>
            <span className="eyebrow">IDENTIDADE</span>
            <h2>Sobre sua barbearia</h2>
            <p>Informações disponíveis no agendamento.</p>
          </div>
          <div className="form-grid">
            <Field label="Nome da barbearia">
              <input name="name" defaultValue={s.name} required minLength={2} />
            </Field>
            <Field label="Nome profissional">
              <input
                name="professional"
                defaultValue={s.professional}
                required
              />
            </Field>
            <Field label="Telefone / WhatsApp">
              <input name="phone" defaultValue={s.phone} type="tel" />
            </Field>
            <Field label="Fuso horário">
              <select name="timezone" defaultValue={s.timezone}>
                <option>America/Recife</option>
                {![
                  "America/Recife",
                  "America/Sao_Paulo",
                  "America/Manaus",
                  "America/Rio_Branco",
                  "America/Belem",
                  "America/Noronha",
                ].includes(s.timezone) && <option>{s.timezone}</option>}
                <option>America/Sao_Paulo</option>
                <option>America/Manaus</option>
                <option>America/Rio_Branco</option>
                <option>America/Belem</option>
                <option>America/Noronha</option>
              </select>
            </Field>
            <Field label="Endereço">
              <input name="address" defaultValue={s.address} />
            </Field>
          </div>
        </section>
        <section className="panel settings-section">
          <div>
            <span className="eyebrow">AGENDA</span>
            <h2>Horários de atendimento</h2>
            <p>Horários, intervalos e políticas de reserva.</p>
          </div>
          <div>
            <div className="form-grid">
              {[
                ["opening", "Abertura"],
                ["closing", "Fechamento"],
                ["breakStart", "Início do intervalo"],
                ["breakEnd", "Fim do intervalo"],
              ].map(([key, label]) => (
                <Field key={key} label={label}>
                  <input
                    name={key}
                    type="time"
                    defaultValue={hm((s as unknown as Row)[key])}
                    required
                  />
                </Field>
              ))}
              <Field label="Intervalo entre opções (min)">
                <input
                  name="slotStep"
                  type="number"
                  min={5}
                  max={120}
                  defaultValue={s.slotStep}
                  required
                />
              </Field>
              <Field label="Antecedência mínima (min)">
                <input
                  name="minNotice"
                  type="number"
                  min={0}
                  max={10080}
                  defaultValue={s.minNotice}
                  required
                />
              </Field>
              <Field label="Reservas até (dias)">
                <input
                  name="horizon"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={s.horizon}
                  required
                />
              </Field>
              <Field label="Cancelar / remarcar até (h antes)">
                <input
                  name="cancellationHours"
                  type="number"
                  min={0}
                  max={168}
                  defaultValue={s.cancellationHours}
                  required
                />
              </Field>
            </div>
            <p className="field-label">Dias sem expediente</p>
            <div className="closed-days">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d, i) => (
                <label className="checkbox" key={d}>
                  <input
                    name="closedDays"
                    type="checkbox"
                    value={i}
                    defaultChecked={s.closedDays.includes(i)}
                  />
                  {d}
                </label>
              ))}
            </div>
            <label className="checkbox">
              <input
                name="requireConfirmation"
                type="checkbox"
                defaultChecked={s.requireConfirmation}
              />
              Novas reservas precisam da minha confirmação.
            </label>
            <p className="footnote">
              Mudanças de expediente não cancelam reservas existentes. Revise a
              agenda ao alterar os horários.
            </p>
          </div>
        </section>
        <section className="panel settings-section">
          <div>
            <span className="eyebrow">CRESCIMENTO</span>
            <h2>Metas e fidelidade</h2>
            <p>Recursos opcionais. Use zero para desativar.</p>
          </div>
          <div className="form-grid">
            <Field label="Meta mensal de receita (R$)">
              <input
                name="monthlyGoal"
                inputMode="decimal"
                defaultValue={(s.monthlyGoal / 100).toFixed(2)}
                required
              />
            </Field>
            <Field label="Cortes por benefício">
              <input
                name="loyaltyVisits"
                type="number"
                min={0}
                max={100}
                defaultValue={s.loyaltyVisits}
                required
              />
            </Field>
            <Field label="Benefício concedido">
              <input
                name="loyaltyBenefit"
                defaultValue={s.loyaltyBenefit}
                placeholder="Ex.: desconto de R$ 20 no próximo corte"
                maxLength={200}
              />
            </Field>
          </div>
        </section>
        <section className="panel settings-section">
          <div>
            <span className="eyebrow">CONEXÕES</span>
            <h2>Integrações</h2>
          </div>
          <div>
            <div className="integration-row">
              <b>WhatsApp oficial</b>
              <span className="badge">Não configurado</span>
            </div>
            <div className="integration-row">
              <b>E-mail transacional</b>
              <span className="badge">Não configurado</span>
            </div>
            <div className="integration-row">
              <b>Conciliação bancária</b>
              <span className="badge">Não configurada</span>
            </div>
            <p className="footnote">
              Contatos pelo WhatsApp são manuais. Nenhum envio automático é
              realizado.
            </p>
            <a href="/privacidade" className="text-link">
              Aviso de privacidade <ArrowRight size={15} />
            </a>
          </div>
        </section>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {success && (
          <p className="success" role="status">
            Configurações salvas.
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          <Save size={17} />
          {busy ? "Salvando…" : "Salvar configurações"}
        </button>
      </fieldset>
      {unsaved.prompt}
    </form>
  );
}
