"use client";
import { useState } from "react";
import { metrics } from "@/lib/metrics";
import type { Snapshot } from "@/lib/types";
import { usePrivateMoney } from "./privacy";
import { SectionTitle } from "./product-ui";
import { Field, csvDownload } from "./shared";
export function MonthlyReview({
  data,
  from,
  to,
}: {
  data: Snapshot;
  from: string;
  to: string;
}) {
  const money = usePrivateMoney(),
    [first, setFirst] = useState(data.today.slice(0, 7)),
    [second, setSecond] = useState(() => {
      const d = new Date(data.today + "T12:00:00Z");
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - 1);
      return d.toISOString().slice(0, 7);
    }),
    [limit, setLimit] = useState(10);
  const values = (month: string) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return null;
    const end = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0,
    ).getDate();
    return metrics(data, month + "-01", month + "-" + end);
  };
  const a = values(first),
    b = values(second),
    rows =
      a && b
        ? [
            ["Recebido líquido", money(a.net), money(b.net)],
            ["Despesas", money(a.expenses), money(b.expenses)],
            ["Saldo operacional", money(a.result), money(b.result)],
            ["Atendimentos concluídos", a.completed.length, b.completed.length],
            ["Ticket médio", money(a.ticket), money(b.ticket)],
          ]
        : [];
  const done = metrics(data, from, to).completed,
    frequent = data.customers
      .map((c) => ({
        client: c,
        visits: done.filter((a) => a.customer_id === c.id).length,
      }))
      .filter((c) => c.visits > 1)
      .sort(
        (a, b) =>
          b.visits - a.visits || a.client.name.localeCompare(b.client.name),
      );
  return (
    <>
      <details className="pocket-disclosure monthly-review">
        <summary>Comparar meses</summary>
        <div className="form-grid">
          <Field label="Primeiro mês">
            <input
              type="month"
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
          </Field>
          <Field label="Comparar com">
            <input
              type="month"
              value={second}
              onChange={(e) => setSecond(e.target.value)}
            />
          </Field>
        </div>
        {rows.length ? (
          <>
            <div
              className="comparison-table"
              role="table"
              aria-label="Comparação mensal"
            >
              <div role="row">
                <span role="columnheader">Indicador</span>
                <b role="columnheader">{first}</b>
                <b role="columnheader">{second}</b>
              </div>
              {rows.map(([label, left, right]) => (
                <div role="row" key={label}>
                  <span role="rowheader">{label}</span>
                  <b role="cell">{left}</b>
                  <b role="cell">{right}</b>
                </div>
              ))}
            </div>
            <button
              className="btn"
              onClick={() => {
                if (a && b)
                  csvDownload("comparacao-mensal.csv", [
                    ["Indicador", first, second],
                    ["Recebido líquido", a.net / 100, b.net / 100],
                    ["Despesas", a.expenses / 100, b.expenses / 100],
                    ["Saldo operacional", a.result / 100, b.result / 100],
                    [
                      "Atendimentos concluídos",
                      a.completed.length,
                      b.completed.length,
                    ],
                    ["Ticket médio", a.ticket / 100, b.ticket / 100],
                  ]);
              }}
            >
              Exportar comparação
            </button>
            <p className="footnote">
              A exportação inclui valores completos. Meses em andamento mostram
              os registros já lançados.
            </p>
          </>
        ) : (
          <p className="muted">Selecione dois meses.</p>
        )}
      </details>
      <details className="pocket-disclosure">
        <summary>Clientes frequentes no período</summary>
        {frequent.slice(0, limit).map(({ client, visits }) => (
          <div className="repeat-client" key={client.id}>
            <b>{client.name}</b>
            <span>{visits} atendimentos concluídos</span>
          </div>
        ))}
        {!frequent.length && (
          <p className="muted">
            Nenhum cliente com dois atendimentos concluídos neste período.
          </p>
        )}
        {frequent.length > limit && (
          <button className="load-more" onClick={() => setLimit(limit + 10)}>
            Mostrar mais clientes
          </button>
        )}
      </details>
    </>
  );
}
