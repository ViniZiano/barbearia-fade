"use client";
import { useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import type { Snapshot } from "@/lib/types";
import { useUnsavedChanges } from "./use-unsaved-changes";
import { Empty, Field } from "./shared";
export function Gallery({
  data,
  refresh,
  onDelete,
}: {
  data: Snapshot;
  refresh: () => Promise<void>;
  onDelete: (id: string) => Promise<unknown>;
}) {
  const unsaved = useUnsavedChanges();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">PORTFÓLIO PRIVADO</span>
          <h2 className="section-heading-title">Acervo de imagens</h2>
          <p>
            Referências de corte para seu acervo. Acesso restrito ao painel.
          </p>
        </div>
      </div>
      <form
        className="panel gallery-upload"
        onChange={unsaved.markDirty}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          const form = e.currentTarget;
          const f = new FormData(form);
          f.set("consent", "true");
          try {
            const r = await fetch("/api/upload", { method: "POST", body: f }),
              d = await r.json();
            if (!r.ok) throw new Error(d.error);
            unsaved.markSaved();
            form.reset();
            await refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Título / descrição">
          <input
            name="title"
            minLength={2}
            maxLength={120}
            required
            placeholder="Ex.: degradê baixo com textura"
          />
        </Field>
        <Field label="Imagem (JPEG, PNG ou WebP, até 5 MB)">
          <input
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/webp"
            required
          />
        </Field>
        <label className="checkbox">
          <input type="checkbox" required />
          Tenho autorização para armazenar e usar esta imagem.
        </label>
        <button className="btn primary" disabled={busy}>
          <ImagePlus size={16} />
          {busy ? "Enviando…" : "Adicionar ao acervo"}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
      {unsaved.prompt}
      <div className="gallery-grid">
        {data.gallery.map((img) => (
          <div className="panel gallery-item" key={img.id}>
            <img src={`/api/image/${img.id}`} alt={img.title} loading="lazy" />
            <div>
              <b>{img.title}</b>
              <button
                className="icon-btn danger"
                aria-label={`Remover ${img.title}`}
                disabled={busy}
                onClick={async () => {
                  if (!confirm("Remover esta imagem do acervo?")) return;
                  setBusy(true);
                  try {
                    await onDelete(img.id);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {!data.gallery.length && (
        <Empty
          title="O próximo detalhe merece um registro."
          text="Adicione a primeira imagem do seu trabalho."
        />
      )}
      <p className="footnote">
        As imagens são reprocessadas e os metadados removidos. A exclusão remove
        o acesso pelo aplicativo; a limpeza física dos arquivos acompanha a
        política de retenção do armazenamento.
      </p>
    </>
  );
}
