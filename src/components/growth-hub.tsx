"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Gift,
  MessageCircle,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  Settings2,
  Sparkles,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { api, Empty, Field, initials, Loading } from "./shared";
import { usePrivateMoney } from "./privacy";
import { clock } from "@/lib/time";
import type { Row, Snapshot } from "@/lib/types";
import type { growthData } from "@/lib/growth";
type GrowthData = Awaited<ReturnType<typeof growthData>>;
type Open = (type: string, value?: Row) => void;
type Save = (action: string, payload: Row) => Promise<void>;
const sections = [
  ["visao", "Visão geral", Sparkles],
  ["retorno", "Retorno de clientes", MessageCircle],
  ["agenda", "Agenda inteligente", CalendarDays],
  ["pacotes", "Pacotes", Gift],
  ["equipe", "Equipe e comissões", Users],
  ["automacoes", "Automações", Send],
] as const;

export function GrowthHub({
  data,
  open,
  refresh,
}: {
  data: Snapshot;
  open: Open;
  refresh: () => Promise<unknown>;
}) {
  const search = useSearchParams(),
    tab = search.get("tab") || "visao";
  const [growth, setGrowth] = useState<GrowthData | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [days, setDays] = useState(30),
    [saving, setSaving] = useState(false);
  const mutation = useRef(false);
  const load = useCallback(async () => {
    const result = await api(`growth?days=${days}`);
    setGrowth(result);
  }, [days]);
  useEffect(() => {
    let alive = true;
    api(`growth?days=${days}`)
      .then((d) => {
        if (alive) {
          setGrowth(d);
          setError("");
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [days]);
  const save: Save = async (action, payload) => {
    if (mutation.current) throw Error("Aguarde a operação em andamento.");
    mutation.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api("action", { action: `growth.${action}`, payload });
      await Promise.all([load(), refresh()]);
      setNotice("Tudo certo. Alterações salvas.");
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      mutation.current = false;
      setSaving(false);
    }
  };
  return (
    <div className="growth-hub" aria-busy={saving}>
      <header className="growth-heading">
        <div>
          <span className="growth-kicker">
            <Sparkles size={13} /> MAIS CONEXÃO. MAIS CUIDADO.
          </span>
          <h2>Seu negócio, um passo à frente.</h2>
          <p>Uma agenda bem cuidada começa com clientes que voltam.</p>
        </div>
        <span className="growth-heading-mark" aria-hidden="true">
          <Scissors size={42} strokeWidth={1} />
        </span>
      </header>
      <nav className="growth-tabs" aria-label="Ferramentas de crescimento">
        {sections.map(([key, label, Icon]) => (
          <Link
            key={key}
            href={`/admin/gestao?area=crescimento&tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
          >
            <Icon size={16} />
            {label}
          </Link>
        ))}
      </nav>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="growth-notice" role="status">
          <Check size={16} />
          {notice}
        </p>
      )}
      {!growth ? (
        <Loading />
      ) : tab === "visao" ? (
        <GrowthOverview growth={growth} data={data} />
      ) : tab === "retorno" ? (
        <ReturnCustomers
          growth={growth}
          data={data}
          days={days}
          setDays={setDays}
          save={save}
          open={open}
        />
      ) : tab === "agenda" ? (
        <SmartAgenda growth={growth} data={data} save={save} />
      ) : tab === "pacotes" ? (
        <Packages growth={growth} data={data} save={save} />
      ) : tab === "equipe" ? (
        <Team growth={growth} save={save} />
      ) : tab === "automacoes" ? (
        <Automations growth={growth} data={data} save={save} />
      ) : (
        <Empty title="Escolha uma ferramenta acima." />
      )}
    </div>
  );
}
function GrowthOverview({
  growth: g,
  data,
}: {
  growth: GrowthData;
  data: Snapshot;
}) {
  const active = g.purchases.filter(
    (p) =>
      !p.revoked_at &&
      p.used < p.credits &&
      new Date(p.expires_at) > new Date(),
  );
  const summaries = [
    [
      "Clientes para reconectar",
      g.returning.length,
      "Sem uma nova reserva há 30 dias",
      "retorno",
      MessageCircle,
    ],
    [
      "Profissionais ativos",
      g.professionals.filter((p) => p.active).length,
      "Cada talento com a sua agenda",
      "equipe",
      Users,
    ],
    [
      "Pacotes em uso",
      active.length,
      "Mais motivos para voltar",
      "pacotes",
      Gift,
    ],
  ] as const;
  return (
    <>
      <div className="growth-summary">
        {summaries.map(([label, value, description, key, Icon]) => (
          <Link
            key={key}
            className="growth-summary-card"
            href={`/admin/gestao?area=crescimento&tab=${key}`}
          >
            <span className="growth-icon">
              <Icon size={20} />
            </span>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{description}</small>
            <ArrowUpRight className="growth-corner" size={17} />
          </Link>
        ))}
      </div>
      <div className="growth-section-head">
        <div>
          <h3>Pequenos cuidados. Grandes retornos.</h3>
          <p>Escolha por onde sua barbearia vai evoluir hoje.</p>
        </div>
      </div>
      <div className="growth-feature-grid">
        {[
          [
            "agenda",
            "Uma rotina que se encaixa",
            "Configure os dias de trabalho e reserve os próximos cortes de uma só vez.",
            "Organizar agenda",
            CalendarDays,
          ],
          [
            "retorno",
            "O próximo corte começa no relacionamento",
            "Encontre quem está há um tempo sem aparecer e acompanhe cada convite de retorno.",
            "Reencontrar clientes",
            MessageCircle,
          ],
          [
            "pacotes",
            "Mais que uma visita. Um hábito.",
            "Crie pacotes, registre a venda e acompanhe cada crédito utilizado.",
            "Conhecer pacotes",
            Gift,
          ],
          [
            "automacoes",
            "Seu atendimento continua fora da cadeira",
            "Prepare lembretes, avisos de vagas e sinal online em um só lugar.",
            "Configurar automações",
            Send,
          ],
        ].map(([key, title, text, cta, Icon]) => {
          const I = Icon as typeof Send;
          return (
            <Link
              className="growth-feature"
              key={String(key)}
              href={`/admin/gestao?area=crescimento&tab=${key}`}
            >
              <I size={24} strokeWidth={1.5} />
              <h3>{String(title)}</h3>
              <p>{String(text)}</p>
              <span>
                {String(cta)}
                <ArrowRight size={16} />
              </span>
            </Link>
          );
        })}
      </div>
      <div className="growth-tip">
        <span className="growth-icon">
          <Scissors size={19} />
        </span>
        <div>
          <b>Um atendimento com a cara de cada cliente.</b>
          <p>
            Abra uma ficha em Clientes para registrar máquina, acabamento,
            preferências e referências autorizadas.
          </p>
        </div>
        <Link href="/admin/clientes" className="text-link">
          Ver clientes
          <ChevronRight size={16} />
        </Link>
      </div>
    </>
  );
}
function ReturnCustomers({
  growth: g,
  data,
  days,
  setDays,
  save,
  open,
}: {
  growth: GrowthData;
  data: Snapshot;
  days: number;
  setDays: (v: number) => void;
  save: Save;
  open: Open;
}) {
  const [selected, setSelected] = useState<Row | null>(null);
  return (
    <>
      <div className="growth-section-head">
        <div>
          <h3>Faz tempo que a gente não se vê.</h3>
          <p>
            Clientes com visitas concluídas e sem uma reserva futura. Até 100
            resultados.
          </p>
        </div>
        <label className="growth-inline-label">
          Sem voltar há
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[30, 45, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n} dias
              </option>
            ))}
          </select>
        </label>
      </div>
      {!g.returning.length ? (
        <GrowthEmpty
          icon={MessageCircle}
          title="Os reencontros estão em dia."
          text="Nenhum cliente corresponde a este período. Experimente outro filtro."
        />
      ) : (
        <div className="growth-client-list">
          {g.returning.map((c) => (
            <article className="growth-client-row" key={c.id}>
              <span className="avatar">{initials(c.name)}</span>
              <div className="growth-client-info">
                <button
                  className="text-link"
                  onClick={() =>
                    open(
                      "client",
                      data.customers.find((v) => v.id === c.id) || c,
                    )
                  }
                >
                  {c.name}
                </button>
                <small>
                  Última visita em{" "}
                  {new Date(c.last_visit).toLocaleDateString("pt-BR", {
                    timeZone: data.settings.timezone,
                  })}{" "}
                  · {c.visits} visitas
                </small>
                {c.last_contact && (
                  <small>
                    Último convite:{" "}
                    {new Date(c.last_contact).toLocaleDateString("pt-BR", {
                      timeZone: data.settings.timezone,
                    })}
                  </small>
                )}
              </div>
              <span className={`growth-pill ${c.communication ? "" : "muted"}`}>
                {c.communication ? "Contato autorizado" : "Sem autorização"}
              </span>
              <button
                className="btn"
                disabled={!c.communication}
                onClick={() => setSelected(c)}
              >
                <MessageCircle size={15} />
                Convidar
              </button>
            </article>
          ))}
        </div>
      )}
      {selected && (
        <GrowthEditor
          title={`Convidar ${selected.name.split(" ")[0]}`}
          close={() => setSelected(null)}
        >
          <p className="muted">
            Personalize o convite no WhatsApp e registre o contato depois do
            envio.
          </p>
          {data.demo ? (
            <p className="growth-tip">
              Contatos externos ficam desativados na demonstração.
            </p>
          ) : (
            <a
              className="btn primary"
              target="_blank"
              rel="noreferrer"
              href={`https://wa.me/55${selected.phone}?text=${encodeURIComponent(`Olá, ${selected.name.split(" ")[0]}! Faz um tempo que a gente não se vê na ${data.settings.name}. Vamos cuidar do seu próximo corte? ${location.origin}/agendar`)}`}
            >
              Preparar convite no WhatsApp
              <ArrowUpRight size={15} />
            </a>
          )}
          <GrowthForm
            submit="Registrar contato realizado"
            onSave={async (f) => {
              await save("contact", {
                customerId: selected.id,
                channel: "whatsapp",
                note: String(f.get("note")),
              });
              setSelected(null);
            }}
          >
            <Field label="Como foi o contato?">
              <textarea
                name="note"
                required
                minLength={3}
                maxLength={500}
                placeholder="Ex.: Convite enviado; cliente vai conferir os horários."
              />
            </Field>
          </GrowthForm>
        </GrowthEditor>
      )}
    </>
  );
}
const weekdays = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];
const hh = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const mm = (value: FormDataEntryValue | null) => {
  const [h, m] = String(value || "00:00")
    .split(":")
    .map(Number);
  return h * 60 + m;
};
function SmartAgenda({
  growth: g,
  data,
  save,
}: {
  growth: GrowthData;
  data: Snapshot;
  save: Save;
}) {
  const [professional, setProfessional] = useState("ph"),
    [mode, setMode] = useState("horarios");
  return (
    <>
      <div className="growth-section-head">
        <div>
          <h3>Uma agenda que acompanha sua rotina.</h3>
          <p>
            Expediente por dia e horários reservados para quem sempre volta.
          </p>
        </div>
      </div>
      <div className="growth-segment">
        {[
          ["horarios", "Expediente semanal"],
          ["recorrencia", "Agendamentos recorrentes"],
        ].map(([k, l]) => (
          <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
            {l}
          </button>
        ))}
      </div>
      {mode === "horarios" ? (
        <section className="growth-card">
          <div className="growth-card-heading">
            <div>
              <span className="growth-kicker">CADA DIA NO SEU RITMO</span>
              <h3>Expediente da semana</h3>
            </div>
            <Field label="Profissional">
              <select
                value={professional}
                onChange={(e) => setProfessional(e.target.value)}
              >
                {g.professionals
                  .filter((p) => p.active)
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          <GrowthForm
            key={professional + JSON.stringify(g.hours)}
            submit="Salvar expediente"
            onSave={(f) =>
              save("hours", {
                professionalId: professional,
                days: weekdays.map((_, weekday) => ({
                  weekday,
                  closed: f.has(`closed${weekday}`),
                  opening: mm(f.get(`open${weekday}`)),
                  closing: mm(f.get(`close${weekday}`)),
                  break_start: mm(f.get(`pause${weekday}`)),
                  break_end: mm(f.get(`resume${weekday}`)),
                })),
              })
            }
          >
            <div className="growth-hours-label" aria-hidden="true">
              <span>Dia</span>
              <span>Fechado</span>
              <span>Abre</span>
              <span>Fecha</span>
              <span>Pausa</span>
              <span>Retorno</span>
            </div>
            {weekdays.map((name, i) => {
              const row = g.hours.find(
                (h) => h.professional_id === professional && h.weekday === i,
              );
              return (
                <div className="growth-hours-row" key={i}>
                  <b>{name}</b>
                  <label className="growth-closed">
                    <input
                      aria-label={`${name} fechado`}
                      type="checkbox"
                      name={`closed${i}`}
                      defaultChecked={
                        row ? row.closed : data.settings.closedDays.includes(i)
                      }
                    />
                    <span>Fechado</span>
                  </label>
                  {[
                    ["open", "Abre", row?.opening ?? data.settings.opening],
                    ["close", "Fecha", row?.closing ?? data.settings.closing],
                    [
                      "pause",
                      "Pausa",
                      row?.break_start ?? data.settings.breakStart,
                    ],
                    [
                      "resume",
                      "Retorno",
                      row?.break_end ?? data.settings.breakEnd,
                    ],
                  ].map(([prefix, label, value]) => (
                    <label key={String(prefix)}>
                      <span>{String(label)}</span>
                      <input
                        aria-label={`${name}: ${label}`}
                        type="time"
                        required
                        name={`${prefix}${i}`}
                        defaultValue={hh(Number(value))}
                      />
                    </label>
                  ))}
                </div>
              );
            })}
            <p className="footnote">
              Reservas futuras são preservadas. Se houver conflito, o sistema
              pede a remarcação antes de mudar o expediente. Para um dia sem
              pausa, informe o mesmo horário em Pausa e Retorno.
            </p>
          </GrowthForm>
        </section>
      ) : (
        <RecurrenceForm growth={g} data={data} save={save} />
      )}
    </>
  );
}
function RecurrenceForm({
  growth: g,
  data,
  save,
}: {
  growth: GrowthData;
  data: Snapshot;
  save: Save;
}) {
  const [client, setClient] = useState(""),
    [service, setService] = useState(
      data.services.find((s) => s.active)?.id || "",
    ),
    [professional, setProfessional] = useState("ph"),
    [date, setDate] = useState(data.today),
    [start, setStart] = useState(""),
    [slots, setSlots] = useState<string[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const key = useRef(crypto.randomUUID());
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setStart("");
    setError("");
    api(`slots?date=${date}&services=${service}&professional=${professional}`)
      .then((r) => {
        if (alive) setSlots(r.slots);
      })
      .catch((e) => {
        if (alive) {
          setSlots([]);
          setError(e.message);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [date, service, professional]);
  return (
    <section className="growth-card">
      <span className="growth-kicker">O PRÓXIMO CORTE JÁ TEM LUGAR</span>
      <h3>Reservar uma sequência</h3>
      <p className="muted">
        Todas as datas são verificadas juntas. Se uma estiver ocupada, nenhuma
        reserva é criada.
      </p>
      <GrowthForm
        submit="Criar agendamentos"
        disabled={!start || !client}
        onSave={async (f) => {
          await save("recurrence", {
            customerId: client,
            serviceIds: [service],
            professionalId: professional,
            start,
            intervalDays: Number(f.get("interval")),
            count: Number(f.get("count")),
            key: key.current,
          });
          key.current = crypto.randomUUID();
          setStart("");
        }}
      >
        <div className="form-grid">
          <Field label="Cliente">
            <select
              required
              value={client}
              onChange={(e) => setClient(e.target.value)}
            >
              <option value="">Selecione um cliente</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Serviço">
            <select
              required
              value={service}
              onChange={(e) => setService(e.target.value)}
            >
              {data.services
                .filter((s) => s.active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Profissional">
            <select
              value={professional}
              onChange={(e) => setProfessional(e.target.value)}
            >
              {g.professionals
                .filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Primeira data">
            <input
              type="date"
              min={data.today}
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Repetir a cada">
            <select name="interval" defaultValue="14">
              {[7, 14, 15, 21, 28, 30].map((n) => (
                <option key={n} value={n}>
                  {n} dias
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quantidade de agendamentos">
            <input
              type="number"
              name="count"
              min={2}
              max={12}
              defaultValue={3}
              required
            />
          </Field>
        </div>
        <Field label="Horário da primeira visita">
          <select
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
          >
            <option value="">
              {loading ? "Consultando…" : "Escolha um horário"}
            </option>
            {slots.map((s) => (
              <option key={s} value={s}>
                {clock(s, data.settings.timezone)}
              </option>
            ))}
          </select>
        </Field>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="footnote">
          A sequência deve estar dentro do horizonte de {data.settings.horizon}{" "}
          dias da agenda. Cada visita pode ser remarcada individualmente.
        </p>
      </GrowthForm>
    </section>
  );
}
function Packages({
  growth: g,
  data,
  save,
}: {
  growth: GrowthData;
  data: Snapshot;
  save: Save;
}) {
  const money = usePrivateMoney(),
    [editor, setEditor] = useState<Row | null>(null),
    [selling, setSelling] = useState<Row | null>(null),
    [redeeming, setRedeeming] = useState<Row | null>(null),
    [revoking, setRevoking] = useState<Row | null>(null);
  const key = useRef(crypto.randomUUID());
  return (
    <>
      <div className="growth-section-head">
        <div>
          <h3>O cuidado continua na próxima visita.</h3>
          <p>Pacotes com créditos, validade e recebimentos no financeiro.</p>
        </div>
        <button className="btn primary" onClick={() => setEditor({})}>
          <Plus size={16} />
          Criar pacote
        </button>
      </div>
      {!g.packages.length ? (
        <GrowthEmpty
          icon={Gift}
          title="Transforme visitas em um hábito."
          text="Crie seu primeiro pacote de serviços para começar."
        />
      ) : (
        <div className="growth-package-grid">
          {g.packages.map((p) => (
            <article
              className={`growth-package ${p.active ? "" : "is-inactive"}`}
              key={p.id}
            >
              <div className="growth-package-top">
                <span className="growth-icon">
                  <Gift size={21} />
                </span>
                <span className="growth-pill">
                  {p.active ? "Disponível" : "Inativo"}
                </span>
              </div>
              <h3>{p.name}</h3>
              <p>
                {p.credits} × {p.service_name}
              </p>
              <strong>{money(p.price)}</strong>
              <small>Validade de {p.validity_days} dias após a compra</small>
              <footer>
                <button
                  className="btn primary"
                  disabled={!p.active}
                  onClick={() => {
                    key.current = crypto.randomUUID();
                    setSelling(p);
                  }}
                >
                  Registrar venda
                  <ArrowRight size={15} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={`Editar ${p.name}`}
                  onClick={() => setEditor(p)}
                >
                  <Settings2 size={17} />
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}
      <div className="growth-section-head">
        <div>
          <h3>Créditos dos clientes</h3>
          <p>
            Últimas 100 compras. O recebimento ocorre na venda; usar um crédito
            não gera outra entrada.
          </p>
        </div>
      </div>
      {!g.purchases.length ? (
        <Empty title="Nenhum pacote vendido ainda." />
      ) : (
        <div className="growth-purchase-list">
          {g.purchases.map((p) => {
            const expired = new Date(p.expires_at) <= new Date(),
              available = !p.revoked_at && !expired && p.used < p.credits;
            return (
              <article className="growth-purchase" key={p.id}>
                <div>
                  <b>{p.customer_name}</b>
                  <span>{p.name}</span>
                  <small>
                    Até{" "}
                    {new Date(p.expires_at).toLocaleDateString("pt-BR", {
                      timeZone: data.settings.timezone,
                    })}
                  </small>
                </div>
                <div className="growth-credit">
                  <b>
                    {p.credits - p.used}
                    <small> / {p.credits}</small>
                  </b>
                  <span>
                    {p.revoked_at
                      ? "Revogado"
                      : expired
                        ? "Expirado"
                        : "créditos restantes"}
                  </span>
                  <progress
                    max={p.credits}
                    value={p.credits - p.used}
                    aria-label="Créditos restantes"
                  />
                </div>
                <div className="growth-row-actions">
                  <button
                    className="btn"
                    disabled={!available}
                    onClick={() => setRedeeming(p)}
                  >
                    Usar crédito
                  </button>
                  {!p.revoked_at && !p.used && (
                    <button
                      className="text-link danger"
                      onClick={() => {
                        key.current = crypto.randomUUID();
                        setRevoking(p);
                      }}
                    >
                      Revogar e registrar devolução
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {editor && (
        <GrowthEditor
          title={editor.id ? "Editar pacote" : "Um novo motivo para voltar"}
          close={() => setEditor(null)}
        >
          <GrowthForm
            submit="Salvar pacote"
            onSave={async (f) => {
              await save("package", {
                id: editor.id,
                name: String(f.get("name")),
                serviceId: String(f.get("service")),
                credits: Number(f.get("credits")),
                price: Math.round(Number(f.get("price")) * 100),
                validityDays: Number(f.get("validity")),
                active: f.has("active"),
              });
              setEditor(null);
            }}
          >
            <Field label="Nome do pacote">
              <input
                name="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={editor.name}
                placeholder="Ex.: Corte sempre em dia"
              />
            </Field>
            <Field label="Serviço incluído">
              <select name="service" defaultValue={editor.service_id} required>
                {data.services
                  .filter((s) => s.active || s.id === editor.service_id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Quantidade de créditos">
                <input
                  name="credits"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={editor.credits || 4}
                  required
                />
              </Field>
              <Field label="Preço total (R$)">
                <input
                  name="price"
                  type="number"
                  min="0.01"
                  max={100000}
                  step="0.01"
                  defaultValue={editor.price ? editor.price / 100 : undefined}
                  required
                />
              </Field>
              <Field label="Validade em dias">
                <input
                  name="validity"
                  type="number"
                  min={1}
                  max={730}
                  defaultValue={editor.validity_days || 90}
                  required
                />
              </Field>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                name="active"
                defaultChecked={editor.active ?? true}
              />
              Disponível para novas vendas
            </label>
          </GrowthForm>
        </GrowthEditor>
      )}
      {selling && (
        <GrowthEditor
          title={`Vender ${selling.name}`}
          close={() => setSelling(null)}
        >
          <p>
            Confirme o recebimento de <b>{money(selling.price)}</b> antes de
            registrar a venda.
          </p>
          <GrowthForm
            submit="Confirmar recebimento e liberar créditos"
            onSave={async (f) => {
              await save("purchase", {
                packageId: selling.id,
                customerId: String(f.get("customer")),
                method: String(f.get("method")),
                key: key.current,
              });
              setSelling(null);
            }}
          >
            <CustomerSelect data={data} />
            <PaymentMethod />
          </GrowthForm>
        </GrowthEditor>
      )}
      {redeeming && (
        <GrowthEditor title="Usar um crédito" close={() => setRedeeming(null)}>
          <p>
            {redeeming.customer_name} · {redeeming.service_name}
          </p>
          <GrowthForm
            submit="Confirmar uso do crédito"
            onSave={async (f) => {
              await save("redeem", {
                purchaseId: redeeming.id,
                appointmentId: String(f.get("appointment")),
              });
              setRedeeming(null);
            }}
          >
            <Field label="Atendimento concluído">
              <select required name="appointment">
                <option value="">Selecione um atendimento</option>
                {data.appointments
                  .filter(
                    (a) =>
                      a.customer_id === redeeming.customer_id &&
                      a.status === "completed" &&
                      a.paid < a.total - a.discount &&
                      a.services.some(
                        (s) =>
                          (s as unknown as Row).service_id ===
                          redeeming.service_id,
                      ),
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {new Date(a.start_at).toLocaleDateString("pt-BR", {
                        timeZone: data.settings.timezone,
                      })}{" "}
                      · {a.services.map((s) => s.name).join(" + ")}
                    </option>
                  ))}
              </select>
            </Field>
            <p className="footnote">
              Um crédito quita um serviço elegível integralmente. Serviços já
              pagos ou com saldo insuficiente são recusados.
            </p>
          </GrowthForm>
        </GrowthEditor>
      )}
      {revoking && (
        <GrowthEditor
          title="Revogar pacote sem uso"
          close={() => setRevoking(null)}
        >
          <p>
            Faça a devolução de {money(revoking.amount)} pelo meio original
            antes de registrar. Os créditos serão revogados.
          </p>
          <GrowthForm
            submit="Confirmar devolução realizada"
            onSave={async (f) => {
              await save("revoke-package", {
                purchaseId: revoking.id,
                reason: String(f.get("reason")),
                key: key.current,
              });
              setRevoking(null);
            }}
          >
            <Field label="Motivo">
              <textarea name="reason" minLength={3} maxLength={300} required />
            </Field>
          </GrowthForm>
        </GrowthEditor>
      )}
    </>
  );
}
function Team({ growth: g, save }: { growth: GrowthData; save: Save }) {
  const money = usePrivateMoney(),
    [editing, setEditing] = useState<Row | null>(null);
  return (
    <>
      <div className="growth-section-head">
        <div>
          <h3>Cada talento tem seu espaço.</h3>
          <p>
            Agendas independentes e comissão percentual preservada em cada
            reserva.
          </p>
        </div>
        <button className="btn primary" onClick={() => setEditing({})}>
          <Plus size={16} />
          Adicionar profissional
        </button>
      </div>
      <div className="growth-team-grid">
        {g.professionals.map((p) => {
          const records = g.commissions.filter(
              (a) => a.professional_id === p.id,
            ),
            total = records.reduce(
              (n, a) =>
                n +
                Math.round(
                  ((a.received + a.package_value) * a.commission_basis_points) /
                    10000,
                ),
              0,
            );
          return (
            <article className="growth-team-card" key={p.id}>
              <div className="growth-team-top">
                <span className="avatar large">{initials(p.name)}</span>
                <span className="growth-pill">
                  {p.active ? "Ativo" : "Inativo"}
                </span>
              </div>
              <h3>{p.name}</h3>
              <p>{p.specialty || "Profissional da barbearia"}</p>
              <div className="growth-team-facts">
                <div>
                  <b>{p.commission_basis_points / 100}%</b>
                  <span>comissão atual</span>
                </div>
                <div>
                  <b>{money(total)}</b>
                  <span>comissão estimada no mês</span>
                </div>
              </div>
              <button className="btn wide" onClick={() => setEditing(p)}>
                <Settings2 size={15} />
                Editar profissional
              </button>
            </article>
          );
        })}
      </div>
      <div className="growth-tip">
        <Wallet size={20} />
        <p>
          Estimativa dos atendimentos concluídos neste mês, sobre recebimentos
          líquidos e a parcela proporcional dos pacotes utilizados. Estornos
          alteram a estimativa. Não representa comissão paga. Alterar a taxa
          vale para novas reservas.
        </p>
      </div>
      {editing && (
        <GrowthEditor
          title={
            editing.id ? "Editar profissional" : "Um novo talento na equipe"
          }
          close={() => setEditing(null)}
        >
          <GrowthForm
            submit="Salvar profissional"
            onSave={async (f) => {
              await save("professional", {
                id: editing.id,
                name: String(f.get("name")),
                specialty: String(f.get("specialty")),
                commission: Number(f.get("commission")),
                active: f.has("active"),
              });
              setEditing(null);
            }}
          >
            <Field label="Nome">
              <input
                name="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={editing.name}
              />
            </Field>
            <Field label="Especialidade (opcional)">
              <input
                name="specialty"
                maxLength={100}
                defaultValue={editing.specialty}
                placeholder="Ex.: Degradê e barba"
              />
            </Field>
            <Field label="Comissão sobre o recebido (%)">
              <input
                name="commission"
                type="number"
                min={0}
                max={100}
                step="0.01"
                defaultValue={(editing.commission_basis_points || 0) / 100}
                required
              />
            </Field>
            <label className="checkbox">
              <input
                name="active"
                type="checkbox"
                defaultChecked={editing.active ?? true}
              />
              Disponível para agendamentos
            </label>
            <p className="footnote">
              O cadastro cria uma agenda. O acesso ao painel continua restrito
              aos administradores autorizados.
            </p>
          </GrowthForm>
        </GrowthEditor>
      )}
      <details className="growth-card growth-details">
        <summary>Detalhamento das comissões deste mês</summary>
        {g.commissions.length ? (
          g.commissions.map((a) => (
            <div className="growth-commission" key={a.id}>
              <span>
                <b>{a.professional_name}</b>
                <small>{a.customer_name}</small>
              </span>
              <span>{a.commission_basis_points / 100}%</span>
              <b>
                {money(
                  Math.round(
                    ((a.received + a.package_value) *
                      a.commission_basis_points) /
                      10000,
                  ),
                )}
              </b>
            </div>
          ))
        ) : (
          <Empty title="Ainda não há atendimentos concluídos neste mês." />
        )}
      </details>
    </>
  );
}
function Automations({
  growth: g,
  data,
  save,
}: {
  growth: GrowthData;
  data: Snapshot;
  save: Save;
}) {
  const c = g.automations;
  const statuses: Record<string, string> = {
    queued: "Na fila",
    sending: "Enviando",
    sent: "Enviado",
    failed: "Revisar entrega",
    cancelled: "Cancelado",
  };
  return (
    <>
      <div className="growth-section-head">
        <div>
          <h3>Mais presença, menos trabalho manual.</h3>
          <p>Você define o cuidado. O sistema organiza os próximos passos.</p>
        </div>
      </div>
      <div className="growth-connections">
        {[
          ["email", "E-mail", "Lembretes por e-mail"],
          ["whatsapp", "WhatsApp", "Lembretes e vagas"],
          ["payment", "Mercado Pago", "Sinal online"],
        ].map(([key, title, detail]) => (
          <div key={key}>
            <span
              className={`growth-connection-dot ${g.connections[key as keyof typeof g.connections] ? "connected" : ""}`}
            />
            <span>
              <b>{title}</b>
              <small>{detail}</small>
            </span>
            <span className="growth-pill">
              {g.connections[key as keyof typeof g.connections]
                ? "Configurado"
                : "A configurar"}
            </span>
          </div>
        ))}
      </div>
      {data.demo && (
        <p className="growth-tip">
          <Sparkles size={19} />
          Você está na demonstração. Pode explorar as configurações; nenhum
          envio ou pagamento externo será realizado.
        </p>
      )}
      <GrowthForm
        key={JSON.stringify(c)}
        submit="Salvar automações"
        onSave={(f) =>
          save("automations", {
            reminders: f.has("reminders"),
            reminderHours: Number(f.get("hours")),
            channel: String(f.get("channel")),
            waitlist: f.has("waitlist"),
            depositPercent: Number(f.get("deposit")),
          })
        }
      >
        <section className="growth-card">
          <div className="growth-card-heading">
            <span className="growth-icon">
              <MessageCircle size={21} />
            </span>
            <div>
              <h3>Lembretes de atendimento</h3>
              <p>
                Um aviso com link pessoal para confirmar ou gerenciar a reserva.
              </p>
            </div>
            <label className="growth-toggle">
              <input
                type="checkbox"
                name="reminders"
                defaultChecked={c.reminders}
              />
              <span>Ativar lembretes</span>
            </label>
          </div>
          <div className="form-grid">
            <Field label="Canal de envio">
              <select name="channel" defaultValue={c.channel}>
                <option value="email">E-mail</option>
                <option value="whatsapp">WhatsApp</option>
              </select>
            </Field>
            <Field label="Antecedência">
              <select name="hours" defaultValue={c.reminder_hours}>
                {[1, 2, 6, 12, 24, 48, 72].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "hora" : "horas"} antes
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>
        <section className="growth-card">
          <div className="growth-card-heading">
            <span className="growth-icon">
              <CalendarDays size={21} />
            </span>
            <div>
              <h3>Uma vaga, uma nova oportunidade</h3>
              <p>
                Avisos pelo WhatsApp para a lista de espera, com convite válido
                por 30 minutos.
              </p>
            </div>
            <label className="growth-toggle">
              <input
                type="checkbox"
                name="waitlist"
                defaultChecked={c.waitlist}
              />
              <span>Ativar avisos de vagas</span>
            </label>
          </div>
          <p className="footnote">
            Use o canal WhatsApp para avisos de vagas. A lista de espera tem
            consentimento e telefone, sem endereço de e-mail. A vaga é validada
            novamente quando o cliente aceita.
          </p>
        </section>
        <section className="growth-card">
          <div className="growth-card-heading">
            <span className="growth-icon">
              <Wallet size={21} />
            </span>
            <div>
              <h3>Sinal para cuidar do compromisso</h3>
              <p>
                Checkout seguro do Mercado Pago, com recebimento confirmado pelo
                servidor.
              </p>
            </div>
          </div>
          <Field label="Percentual do valor da reserva">
            <select name="deposit" defaultValue={c.deposit_percent}>
              {[0, 10, 20, 25, 30, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n ? `${n}% de sinal` : "Desativado"}
                </option>
              ))}
            </select>
          </Field>
          <p className="footnote">
            O sinal fica disponível no link da reserva e é abatido do saldo. A
            reserva ocupa a agenda durante o pagamento; cancelamento e devolução
            são ações separadas.
          </p>
        </section>
        <p className="footnote">
          {c.last_run_at
            ? `Último processamento: ${new Date(c.last_run_at).toLocaleString("pt-BR", { timeZone: data.settings.timezone })}.`
            : "Aguardando o primeiro processamento automático."}{" "}
          Conecte os canais e configure a execução automática antes de depender
          dos avisos.
        </p>
      </GrowthForm>
      <details className="growth-card growth-details">
        <summary>
          Histórico de envios <span>{g.messages.length} recentes</span>
        </summary>
        {g.messages.length ? (
          g.messages.map((m) => (
            <div className="growth-message" key={m.id}>
              <span>
                <b>{m.channel === "email" ? "E-mail" : "WhatsApp"}</b>
                <small>
                  {new Date(m.due_at).toLocaleString("pt-BR", {
                    timeZone: data.settings.timezone,
                  })}
                </small>
                {m.last_error && <small>{m.last_error}</small>}
              </span>
              <span className="growth-pill">{statuses[m.status]}</span>
              {m.status === "failed" && (
                <button
                  className="btn"
                  onClick={() => {
                    if (
                      confirm(
                        "Confira o provedor antes de repetir: o envio anterior pode ter sido entregue. Tentar novamente?",
                      )
                    )
                      void save("retry-message", { id: m.id }).catch(() => {});
                  }}
                >
                  <RefreshCw size={14} />
                  Tentar novamente
                </button>
              )}
            </div>
          ))
        ) : (
          <Empty
            title="Nenhum envio registrado ainda."
            text="As mensagens aparecem aqui após o processamento das automações."
          />
        )}
      </details>
    </>
  );
}
function CustomerSelect({ data }: { data: Snapshot }) {
  return (
    <Field label="Cliente">
      <select name="customer" required>
        <option value="">Selecione um cliente</option>
        {data.customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
function PaymentMethod() {
  return (
    <Field label="Recebido em">
      <select name="method">
        <option value="pix">Pix</option>
        <option value="cash">Dinheiro</option>
        <option value="credit">Cartão de crédito</option>
        <option value="debit">Cartão de débito</option>
        <option value="other">Outro</option>
      </select>
    </Field>
  );
}
function GrowthForm({
  children,
  onSave,
  submit,
  disabled = false,
}: {
  children: React.ReactNode;
  onSave: (f: FormData) => Promise<unknown>;
  submit: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const submitting = useRef(false);
  return (
    <form
      className="growth-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError("");
        try {
          await onSave(new FormData(e.currentTarget));
        } catch (e) {
          setError((e as Error).message);
        } finally {
          submitting.current = false;
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy}>{children}</fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="growth-form-footer">
        <button className="btn primary" disabled={busy || disabled}>
          {busy ? "Salvando…" : submit}
          {!busy && <Check size={16} />}
        </button>
      </div>
    </form>
  );
}
function GrowthEditor({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => {
      ref.current?.close();
    };
  }, []);
  return (
    <dialog
      className="growth-editor"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <header>
        <h3>{title}</h3>
        <button
          type="button"
          className="icon-btn"
          aria-label="Fechar formulário"
          onClick={close}
        >
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
function GrowthEmpty({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Gift;
  title: string;
  text: string;
}) {
  return (
    <div className="growth-empty">
      <span className="growth-icon">
        <Icon size={29} strokeWidth={1.4} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

export function CutPreferences({
  customerId,
  gallery,
}: {
  customerId: string;
  gallery: Row[];
}) {
  const [data, setData] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    let alive = true;
    api(`growth/preferences?customer=${encodeURIComponent(customerId)}`)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [customerId]);
  return (
    <details className="growth-preferences">
      <summary>
        <Scissors size={17} />
        Ficha do corte<span>Preferências e referências</span>
      </summary>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      {data ? (
        <GrowthForm
          submit="Salvar ficha"
          onSave={async (f) => {
            await api("action", {
              action: "growth.preferences",
              payload: {
                customerId,
                clipper: String(f.get("clipper")),
                finish: String(f.get("finish")),
                preferences: String(f.get("preferences")),
                photoIds: f.getAll("photos").map(String),
              },
            });
            setNotice("Ficha atualizada.");
          }}
        >
          <div className="form-grid">
            <Field label="Máquina / pente">
              <input
                name="clipper"
                maxLength={100}
                defaultValue={data.preferences.clipper}
                placeholder="Ex.: 0,5 nas laterais"
              />
            </Field>
            <Field label="Acabamento">
              <input
                name="finish"
                maxLength={200}
                defaultValue={data.preferences.finish}
                placeholder="Ex.: Natural, sem navalha"
              />
            </Field>
          </div>
          <Field label="Como o cliente gosta">
            <textarea
              name="preferences"
              maxLength={2000}
              defaultValue={data.preferences.preferences}
              placeholder="Textura, comprimento, produtos e cuidados…"
            />
          </Field>
          {gallery.some((i) => i.consent) && (
            <div className="growth-photo-options">
              <span>Referências autorizadas do acervo · até 8</span>
              {gallery
                .filter((i) => i.consent)
                .map((img) => (
                  <label key={img.id}>
                    <input
                      type="checkbox"
                      name="photos"
                      value={img.id}
                      defaultChecked={data.preferences.photo_ids.includes(
                        img.id,
                      )}
                    />
                    <img
                      src={`/api/image/${img.id}`}
                      alt={img.title}
                      loading="lazy"
                    />
                    <span>{img.title}</span>
                  </label>
                ))}
            </div>
          )}
          <p className="footnote">
            Use o Acervo de imagens, em Gestão, para adicionar fotos
            autorizadas.
          </p>
        </GrowthForm>
      ) : (
        !error && <Loading />
      )}
    </details>
  );
}
