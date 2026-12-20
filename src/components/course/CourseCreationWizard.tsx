import { useEffect, useMemo, useRef, useState } from "react";
import "./courseWizard.css";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  GraduationCap,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button, ConfirmDialog, Dialog, Field, IconButton, IconChip, Input, Notice, Select, Textarea, formatBRL } from "@/components/kit";
import { ProductArt } from "@/components/products/ProductCover";
import "@/components/products/products.css";
import { COURSE_CATEGORIES, getCategoryLabel } from "@/components/course/contentPresentation";
import { cn } from "@/lib/utils";

interface Product {
  id: string;
  name: string;
  price: number;
}

interface EditModulePreview {
  id?: string;
  title: string;
  banner_url?: string | null;
  lessonsCount?: number;
}

interface WizardProps {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  products: Product[];
  editCourse?: {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    product_id: string | null;
    thumbnail_url: string | null;
    modules?: EditModulePreview[];
  } | null;
  onSaved: () => void;
}

const STARTER_TEMPLATES = [
  { name: "Curso completo", description: "Cinco módulos, do básico ao bônus", icon: BookOpen, modules: ["Boas-vindas", "Fundamentos", "Implementação", "Avançado", "Bônus"] },
  { name: "Curso rápido", description: "Quatro módulos, direto ao ponto", icon: Sparkles, modules: ["Comece aqui", "O método", "Aplicação", "Próximos passos"] },
  { name: "Mentoria", description: "Trilha com encontros e comunidade", icon: Layers, modules: ["Onboarding", "Trilha principal", "Lives gravadas", "Comunidade"] },
] as const;

const MAX_TITLE = 80;
const MAX_DESCRIPTION = 280;
const MAX_MODULE_TITLE = 80;
const ACCEPTED_IMAGES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

interface ModuleDraft {
  id: string;
  title: string;
}

function buildModule(title: string): ModuleDraft {
  return { id: `mod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: title.trim() };
}

type Step = 1 | 2 | 3;

const STEPS: { n: Step; label: string; helper: string }[] = [
  { n: 1, label: "Informações", helper: "Nome, produto e capa" },
  { n: 2, label: "Módulos", helper: "Estrutura do conteúdo" },
  { n: 3, label: "Revisão", helper: "Confira antes de criar" },
];

export default function CourseCreationWizard({ open, onOpenChange, products, editCourse, onSaved }: WizardProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const initialRef = useRef("");
  const [step, setStep] = useState<Step>(1);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [newModuleName, setNewModuleName] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const [form, setForm] = useState({ title: "", description: "", category: "geral", product_id: "", thumbnail_url: "" });
  const [modules, setModules] = useState<ModuleDraft[]>([]);

  const isEditing = !!editCourse;

  useEffect(() => {
    if (!open) return;
    const next = {
      title: editCourse?.title || "",
      description: editCourse?.description || "",
      category: editCourse?.category || "geral",
      product_id: editCourse?.product_id || "",
      thumbnail_url: editCourse?.thumbnail_url || "",
    };
    setStep(1);
    setNewModuleName("");
    setConfirmDiscard(false);
    setForm(next);
    setModules([]);
    initialRef.current = JSON.stringify({ form: next, modules: [] });
  }, [open, editCourse]);

  const titleValid = form.title.trim().length >= 3;
  const dirty = JSON.stringify({ form, modules: modules.map((m) => m.title) }) !== initialRef.current;
  const busy = saving || uploading;

  // A categoria salva pode ser um valor antigo que não está na lista: mantém visível e preservado.
  const categoryIsKnown = COURSE_CATEGORIES.some((c) => c.value === form.category);

  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else onOpenChange(false);
  };

  const handleFile = async (file: File) => {
    if (!user) { toast.error("Sua sessão expirou. Entre de novo para enviar a capa."); return; }
    if (!ACCEPTED_IMAGES.includes(file.type)) {
      toast.error("Use uma imagem PNG, JPG, WEBP ou GIF.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A imagem passa de 5 MB. Escolha uma menor.");
      return;
    }
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      // O bucket exige que o primeiro nível do caminho seja o id do usuário.
      const path = `${user.id}/thumbnails/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("product-images").upload(path, file);
      if (error) throw error;
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      setForm((c) => ({ ...c, thumbnail_url: data.publicUrl }));
      toast.success("Capa enviada.");
    } catch {
      toast.error("Não foi possível enviar a capa. Tente de novo.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const addModule = (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    if (modules.some((m) => m.title.trim().toLowerCase() === clean.toLowerCase())) {
      toast.info("Já existe um módulo com esse nome.");
      return;
    }
    setModules((cur) => [...cur, buildModule(clean)]);
    setNewModuleName("");
  };

  const updateModule = (id: string, title: string) => setModules((cur) => cur.map((m) => (m.id === id ? { ...m, title } : m)));
  const removeModule = (id: string) => setModules((cur) => cur.filter((m) => m.id !== id));

  const moveModule = (from: number, to: number) => {
    if (from === to || to < 0 || to >= modules.length) return;
    setModules((cur) => {
      const next = [...cur];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const applyTemplate = (tpl: (typeof STARTER_TEMPLATES)[number]) => {
    setModules(tpl.modules.map((title) => buildModule(title)));
  };

  const goNext = () => {
    if (step === 1) {
      if (!titleValid) {
        toast.error("O nome da área precisa ter pelo menos 3 letras.");
        return;
      }
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    }
  };

  const goBack = () => setStep((s) => (s > 1 ? ((s - 1) as Step) : s));

  const saveCourse = async () => {
    if (savingRef.current) return;
    if (!user || !titleValid) {
      toast.error("Dê um nome para a área, com pelo menos 3 letras.");
      setStep(1);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        category: form.category.trim() || "geral",
        product_id: form.product_id || null,
        thumbnail_url: form.thumbnail_url || null,
        user_id: user.id,
        is_published: false,
      };

      if (editCourse) {
        const { user_id: _userId, is_published: _isPublished, ...updatePayload } = payload;
        const { error } = await supabase.from("courses").update(updatePayload).eq("id", editCourse.id).eq("user_id", user.id);
        if (error) throw error;
        toast.success("Detalhes da área salvos.");
        onOpenChange(false);
        onSaved();
        return;
      }

      const { data, error } = await supabase.from("courses").insert(payload).select().maybeSingle();
      if (error || !data) throw error ?? new Error("Falha ao criar.");

      let modulesFailed = false;
      if (modules.length > 0) {
        const { error: modErr } = await supabase.from("modules").insert(
          modules.map((m, i) => ({ course_id: data.id, title: m.title.trim() || `Módulo ${i + 1}`, sort_order: i })),
        );
        modulesFailed = !!modErr;
      }

      if (modulesFailed) toast.warning("A área foi criada, mas os módulos não foram salvos. Adicione-os no editor de conteúdo.");
      else toast.success("Área criada como rascunho. Agora adicione as aulas.");
      onOpenChange(false);
      onSaved();
      navigate(`/vendas/conteudo/${data.id}/builder`);
    } catch {
      toast.error(isEditing ? "Não foi possível salvar os detalhes. Tente de novo." : "Não foi possível criar a área. Tente de novo.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const selectedProduct = useMemo(() => products.find((p) => p.id === form.product_id), [products, form.product_id]);
  const current = STEPS[step - 1];

  const categoryOptions = [
    ...(!categoryIsKnown && form.category ? [{ value: form.category, label: form.category }] : []),
    ...COURSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
  ];
  const productOptions = [
    { value: "none", label: "Nenhum (vincular depois)" },
    ...products.map((p) => ({ value: p.id, label: p.name, hint: formatBRL(p.price) })),
  ];

  const infoFields = (
    <div className="cw-fields">
      <Field label={<>Nome da área<span className="cw-count">{form.title.length}/{MAX_TITLE}</span></>}
        hint="É o nome que o aluno vê ao entrar." error={form.title.length > 0 && !titleValid ? "Use pelo menos 3 letras." : undefined}>
        {(c) => <Input {...c} size="lg" value={form.title} onChange={(e) => setForm((cur) => ({ ...cur, title: e.target.value.slice(0, MAX_TITLE) }))} placeholder="Ex.: Domine o marketing digital" autoComplete="off" />}
      </Field>

      <Field label={<>Descrição curta<span className="cw-count">{form.description.length}/{MAX_DESCRIPTION}</span></>}>
        {(c) => <Textarea {...c} rows={3} value={form.description} onChange={(e) => setForm((cur) => ({ ...cur, description: e.target.value.slice(0, MAX_DESCRIPTION) }))} placeholder="Em uma frase, o que o aluno vai aprender?" />}
      </Field>

      <div className="cw-cols">
        <Field label="Categoria">
          {(c) => <Select {...c} value={form.category} onValueChange={(v) => setForm((cur) => ({ ...cur, category: v }))} options={categoryOptions} />}
        </Field>
        <Field label="Produto vinculado" hint="Quem comprar esse produto recebe acesso à área.">
          {(c) => <Select {...c} value={form.product_id || "none"} onValueChange={(v) => setForm((cur) => ({ ...cur, product_id: v === "none" ? "" : v }))} options={productOptions} />}
        </Field>
      </div>

      <div className="cn-field">
        <span className="cn-label">Capa</span>
        <div
          className="cw-cover-drop"
          data-has={form.thumbnail_url ? true : undefined}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void handleFile(f); }}
        >
          <span className="cw-cover-art"><ProductArt product={{ name: form.title || "Área", image_url: form.thumbnail_url || null }} /></span>
          <div className="cw-cover-text">
            <b>{uploading ? "Enviando a capa…" : form.thumbnail_url ? "Capa da área" : "Escolha uma imagem ou arraste até aqui"}</b>
            <small>Imagem horizontal em PNG, JPG, WEBP ou GIF, até 5 MB.</small>
            <div className="cw-cover-actions">
              <Button size="sm" variant="soft" icon={<Upload aria-hidden />} busy={uploading} onClick={() => fileInputRef.current?.click()}>{form.thumbnail_url ? "Trocar imagem" : "Enviar imagem"}</Button>
              {form.thumbnail_url && <Button size="sm" variant="danger-quiet" icon={<Trash2 aria-hidden />} disabled={uploading} onClick={() => setForm((c) => ({ ...c, thumbnail_url: "" }))}>Remover capa</Button>}
            </div>
          </div>
        </div>
        <input ref={fileInputRef} type="file" accept={ACCEPTED_IMAGES.join(",")} className="hidden" aria-label="Escolher capa da área"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }} />
      </div>
    </div>
  );

  const footer = (
    <>
      <Button variant="ghost" onClick={step === 1 || isEditing ? requestClose : goBack} disabled={busy}>{step === 1 || isEditing ? "Cancelar" : "Voltar"}</Button>
      {isEditing || step === 3 ? (
        <Button variant="primary" icon={<Check aria-hidden />} busy={saving} disabled={busy || !titleValid} onClick={saveCourse}>
          {saving ? (isEditing ? "Salvando…" : "Criando…") : isEditing ? "Salvar alterações" : "Criar área"}
        </Button>
      ) : (
        <Button variant="primary" disabled={busy || (step === 1 && !titleValid)} onClick={goNext}>Continuar</Button>
      )}
    </>
  );

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => { if (next) onOpenChange(true); else requestClose(); }}
        size={isEditing ? "lg" : "xl"}
        busy={busy}
        className="cw-dialog"
        title={isEditing ? "Editar detalhes da área" : "Nova área de membros"}
        description={isEditing ? editCourse?.title : <>Etapa {step} de 3. {current.helper}.</>}
        footer={footer}
        footerLead={!isEditing && step < 3 ? "A área nasce como rascunho." : undefined}
      >
        {!isEditing && (
          <ol className="cw-steps" aria-label="Etapas">
            {STEPS.map((s) => {
              const done = step > s.n;
              const active = step === s.n;
              return (
                <li key={s.n} aria-current={active ? "step" : undefined} data-done={done || undefined}>
                  <span className="cw-step-n">{done ? <Check aria-hidden /> : s.n}</span>
                  <span className="cw-step-t"><b>{s.label}</b><small>{s.helper}</small></span>
                </li>
              );
            })}
          </ol>
        )}

        <div className={cn(!isEditing && "cw-layout")}>
          <div key={isEditing ? "edit" : step} className="cw-main cn-rise">
            {isEditing && (
              <>
                {infoFields}
                <Notice icon={<Settings2 aria-hidden />} title="Módulos e aulas ficam no editor de conteúdo"
                  actions={<Button size="sm" variant="soft" disabled={busy} onClick={() => { onOpenChange(false); navigate(`/vendas/conteudo/${editCourse?.id}/builder`); }}>Abrir editor de conteúdo</Button>}>
                  Para mudar a ordem, renomear módulos ou subir aulas, abra o editor.
                </Notice>
              </>
            )}

            {!isEditing && step === 1 && infoFields}

            {!isEditing && step === 2 && (
              <div className="cw-fields">
                <div>
                  <h3 className="cn-h3">Módulos da área</h3>
                  <p className="cn-hint !pl-0 mt-1">Os módulos agrupam as aulas. Você cria as aulas de cada módulo no editor de conteúdo, e dá para mudar tudo depois.</p>
                </div>

                {modules.length === 0 && (
                  <div>
                    <p className="cw-sub">Comece por um modelo</p>
                    <div className="cw-templates">
                      {STARTER_TEMPLATES.map((tpl, i) => {
                        const TplIcon = tpl.icon;
                        return (
                          <button key={tpl.name} type="button" onClick={() => applyTemplate(tpl)} className="cw-template">
                            <IconChip tone={(["blue", "sky", "teal"] as const)[i]} size="lg"><TplIcon /></IconChip>
                            <b>{tpl.name}</b>
                            <small>{tpl.description}</small>
                            <span className="cw-template-mods" aria-hidden>{tpl.modules.map((m) => <i key={m} />)}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="cn-hint !pl-0 mt-3">Ou adicione os módulos um a um, logo abaixo.</p>
                  </div>
                )}

                {modules.length > 0 && (
                  <ul className="cw-mods" aria-label="Módulos">
                    {modules.map((mod, i) => (
                      <li
                        key={mod.id}
                        draggable
                        onDragStart={() => setDraggedIdx(i)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => { e.preventDefault(); if (draggedIdx !== null) moveModule(draggedIdx, i); setDraggedIdx(null); }}
                        onDragEnd={() => setDraggedIdx(null)}
                        className="cw-mod"
                        data-dragging={draggedIdx === i || undefined}
                      >
                        <GripVertical aria-hidden className="cw-grip" />
                        <span className="cw-mod-n">{i + 1}</span>
                        <input
                          value={mod.title}
                          onChange={(e) => updateModule(mod.id, e.target.value.slice(0, MAX_MODULE_TITLE))}
                          aria-label={`Nome do módulo ${i + 1}`}
                          placeholder={`Módulo ${i + 1}`}
                          className="cw-mod-input"
                        />
                        <div className="cw-mod-actions">
                          <IconButton label={`Subir o módulo ${i + 1}`} size="sm" variant="ghost" disabled={i === 0} onClick={() => moveModule(i, i - 1)}><ArrowUp aria-hidden /></IconButton>
                          <IconButton label={`Descer o módulo ${i + 1}`} size="sm" variant="ghost" disabled={i === modules.length - 1} onClick={() => moveModule(i, i + 1)}><ArrowDown aria-hidden /></IconButton>
                          <IconButton label={`Remover o módulo ${i + 1}`} size="sm" variant="danger-quiet" onClick={() => removeModule(mod.id)}><Trash2 aria-hidden /></IconButton>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <form className="cw-add" onSubmit={(e) => { e.preventDefault(); addModule(newModuleName); }}>
                  <Input value={newModuleName} onChange={(e) => setNewModuleName(e.target.value.slice(0, MAX_MODULE_TITLE))} aria-label="Nome do novo módulo" placeholder="Nome do novo módulo, ex.: Fundamentos" autoComplete="off" className="min-w-0 flex-1" />
                  <Button type="submit" variant="soft" icon={<Plus aria-hidden />} disabled={!newModuleName.trim()}>Adicionar</Button>
                </form>
              </div>
            )}

            {!isEditing && step === 3 && (
              <div className="cw-fields">
                <div>
                  <h3 className="cn-h3">Confira antes de criar</h3>
                  <p className="cn-hint !pl-0 mt-1">Dá para mudar tudo depois. A área nasce como rascunho e só aparece para os alunos quando você publicar.</p>
                </div>
                <div className="cw-review">
                  <div className="cw-review-top">
                    <span className="cw-review-art"><ProductArt product={{ name: form.title || "Área", image_url: form.thumbnail_url || null }} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="cw-review-title">{form.title.trim()}</p>
                      {form.description.trim() && <p className="cw-review-desc">{form.description.trim()}</p>}
                    </div>
                  </div>
                  <dl className="cw-review-dl">
                    <div><dt>Categoria</dt><dd>{getCategoryLabel(form.category) || "Outros"}</dd></div>
                    <div><dt>Produto vinculado</dt><dd>{selectedProduct?.name ?? "Nenhum"}</dd></div>
                    <div><dt>Módulos</dt><dd>{modules.length === 0 ? "Nenhum por enquanto" : `${modules.length} ${modules.length === 1 ? "módulo" : "módulos"}`}</dd></div>
                  </dl>
                  {modules.length > 0 && (
                    <ol className="cw-review-mods">
                      {modules.map((m, i) => <li key={m.id}><span>{i + 1}</span>{m.title.trim() || `Módulo ${i + 1}`}</li>)}
                    </ol>
                  )}
                </div>

                {!selectedProduct && (
                  <Notice tone="warn" icon={<Layers aria-hidden />} title="Sem produto vinculado">
                    Sem um produto, a compra não libera acesso à área. Você pode vincular depois, em Editar detalhes.
                  </Notice>
                )}
                {!form.thumbnail_url && (
                  <Notice icon={<ImageIcon aria-hidden />} title="Sem capa">
                    A área aparece com a arte gerada pelo nome no lugar da imagem. Dá para enviar a capa depois.
                  </Notice>
                )}
              </div>
            )}
          </div>

          {!isEditing && (
            // Como a área aparece para o aluno, montando enquanto a pessoa preenche. Repete o formulário, por isso fica fora da leitura de tela.
            <aside className="cw-preview" aria-hidden="true">
              <p className="cw-preview-eyebrow"><GraduationCap /> Como o aluno vai ver</p>
              <div className="cw-card">
                <div className="cw-cover"><ProductArt product={{ name: form.title || "Área", image_url: form.thumbnail_url || null }} /></div>
                <div className="cw-card-body">
                  <p className="cw-card-title">{form.title.trim() || "Nome da sua área"}</p>
                  <p className="cw-card-desc">{form.description.trim() || "A descrição curta aparece aqui, logo abaixo do nome."}</p>
                  <div className="cw-bar"><i /></div>
                  <p className="cw-card-meta">{modules.length === 0 ? "Ainda sem módulos" : `${modules.length} ${modules.length === 1 ? "módulo" : "módulos"}`}<span>0%</span></p>
                </div>
              </div>
              {modules.length > 0 && (
                <ol className="cw-modules">
                  {modules.slice(0, 5).map((m, i) => <li key={m.id ?? i}><b>{i + 1}</b><span>{m.title.trim() || `Módulo ${i + 1}`}</span></li>)}
                  {modules.length > 5 && <li className="cw-more">e mais {modules.length - 5}</li>}
                </ol>
              )}
              <p className="cw-access">{selectedProduct ? <>Quem comprar <b>{selectedProduct.name}</b> recebe o acesso.</> : "Sem produto vinculado, ninguém recebe o acesso pela compra."}</p>
            </aside>
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard} onOpenChange={setConfirmDiscard} tone="danger"
        title={isEditing ? "Descartar as alterações?" : "Descartar esta área?"} confirmLabel="Descartar" cancelLabel="Continuar editando"
        description={isEditing ? "As mudanças que você fez nos detalhes ainda não foram salvas." : "O que você preencheu ainda não foi salvo e vai ser perdido."}
        onConfirm={() => { setConfirmDiscard(false); onOpenChange(false); }}
      />
    </>
  );
}
