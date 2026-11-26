import { emitNotification } from "./notifications";
import type { Database } from "./db";
import { defaults, locked } from "./db";
import { hash, id, secret } from "./security";
import { addDay, dayKey, localDate } from "./time";
export async function seedDemo(db: Database) {
  await locked(db, async (tx) => {
    if ((await tx.query("SELECT id FROM users WHERE id='demo'")).rows.length)
      return;
    await tx.query(
      "INSERT INTO users(id,name,email,password_hash) VALUES('demo','PH','demo@invalid.local','disabled')",
    );
    const services = [
      [
        "corte",
        "Corte masculino",
        "Na tesoura ou na máquina, do seu jeito.",
        4500,
        35,
        5,
        "Corte",
      ],
      [
        "degrade",
        "Degradê",
        "Transição precisa e acabamento impecável.",
        5000,
        45,
        5,
        "Corte",
      ],
      [
        "barba",
        "Barba completa",
        "Desenho, toalha quente e finalização.",
        3500,
        25,
        5,
        "Barba",
      ],
      [
        "combo",
        "Corte + barba",
        "Seu visual completo, em um só atendimento.",
        7500,
        60,
        5,
        "Corte",
      ],
      [
        "acabamento",
        "Acabamento",
        "Os detalhes que fazem a diferença.",
        2000,
        15,
        0,
        "Acabamento",
      ],
      [
        "sobrancelha",
        "Sobrancelha",
        "Alinhamento natural e preciso.",
        1500,
        10,
        0,
        "Adicional",
      ],
    ];
    for (const v of services)
      await tx.query(
        "INSERT INTO services(id,name,description,price,duration,preparation,category) VALUES($1,$2,$3,$4,$5,$6,$7)",
        v,
      );
    const names = [
      "Lucas Almeida",
      "Gabriel Santos",
      "Rafael Costa",
      "Matheus Oliveira",
      "Bruno Ferreira",
      "Pedro Henrique",
      "Felipe Souza",
      "André Lima",
      "Gustavo Rocha",
      "Thiago Martins",
      "Diego Ribeiro",
      "Vinícius Alves",
      "Leonardo Dias",
      "Caio Pereira",
      "Eduardo Mendes",
      "Daniel Carvalho",
    ];
    for (let n = 0; n < names.length; n++)
      await tx.query(
        "INSERT INTO customers(id,name,phone,email,created_at) VALUES($1,$2,$3,$4,$5)",
        [
          `demo-c${n}`,
          names[n],
          `1190000${String(n).padStart(4, "0")}`,
          `cliente${n}@example.invalid`,
          new Date(Date.now() - 80 * 86400000).toISOString(),
        ],
      );
    const today = dayKey();
    for (let offset = -28; offset <= 3; offset++) {
      const date = addDay(today, offset);
      if (new Date(`${date}T12:00:00Z`).getUTCDay() === 0) continue;
      const times =
        offset === 0
          ? [540, 600, 660, 780, 855, 930, 1020, 1110]
          : [540, 610, 800, 890, 1010];
      for (let j = 0; j < times.length; j++) {
        const v = services[(j + Math.abs(offset)) % 4],
          aid = id(),
          cid = `demo-c${(j * 3 + Math.abs(offset)) % names.length}`;
        const start = localDate(date, times[j], defaults.timezone),
          end = new Date(start.getTime() + Number(v[4]) * 60000),
          until = new Date(end.getTime() + Number(v[5]) * 60000);
        const past = offset < 0;
        const cancelled = past && j === 4 && offset % 4 === 0;
        const status = cancelled
          ? "cancelled"
          : past
            ? "completed"
            : j % 3 === 0
              ? "pending"
              : "confirmed";
        await tx.query(
          "INSERT INTO appointments(id,professional_id,customer_id,start_at,end_at,occupied_until,status,attendance,total,source,token_hash,token_expires) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
          [
            aid,
            "ph",
            cid,
            start.toISOString(),
            end.toISOString(),
            until.toISOString(),
            status,
            past && !cancelled ? "finished" : "not_started",
            v[3],
            "manual",
            hash(secret()),
            new Date(start.getTime() + 30 * 86400000).toISOString(),
          ],
        );
        await tx.query(
          "INSERT INTO appointment_services(id,appointment_id,service_id,name,price,duration,preparation,category) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [id(), aid, v[0], v[1], v[3], v[4], v[5], v[6]],
        );
        if (!cancelled)
          await tx.query(
            "INSERT INTO schedule_occupancy(id,professional_id,appointment_id,start_at,end_at) VALUES($1,$2,$3,$4,$5)",
            [id(), "ph", aid, start.toISOString(), until.toISOString()],
          );
        if (past && !cancelled)
          await tx.query(
            "INSERT INTO payments(id,appointment_id,amount,method,received_at,user_id,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7)",
            [
              id(),
              aid,
              v[3],
              ["pix", "cash", "debit"][j % 3],
              end.toISOString(),
              "demo",
              id(),
            ],
          );
      }
    }
    for (const [description, category, amount, offset] of [
      ["Lâminas e descartáveis", "Materiais", 6800, -2],
      ["Produtos de finalização", "Produtos", 12400, -5],
      ["Internet do mês", "Estrutura", 9900, -9],
      ["Manutenção da máquina", "Equipamentos", 8500, -12],
    ] as const)
      await tx.query(
        "INSERT INTO expenses(id,description,category,amount,date,method,user_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id(),
          description,
          category,
          amount,
          addDay(today, offset),
          "pix",
          "demo",
        ],
      );
    await emitNotification(tx, {
      kind: "legacy",
      title: "Bem-vindo ao seu espaço",
      detail:
        "Este ambiente contém apenas dados fictícios. Explore a operação com segurança.",
    });
  });
}
