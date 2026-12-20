import { BarChart3, Copy, ExternalLink, Eye, EyeOff, MoreHorizontal, Pencil, Settings2, Trash2 } from "lucide-react";
import { IconButton, Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/kit";

export interface CourseMenuHandlers {
  onOpenBuilder: () => void;
  onOpenEdit: () => void;
  onOpenAnalytics: () => void;
  onTogglePublish: () => void;
  onCopyLink: () => void;
  onOpenPreview: () => void;
  onDelete: () => void;
}

/** Menu de três pontos de uma área de membros (usado no cartão e na linha da lista). */
export function CourseActionsMenu({ title, isLive, held = false, handlers, triggerClassName }: { title: string; isLive: boolean; held?: boolean; handlers: CourseMenuHandlers; triggerClassName?: string }) {
  return (
    <Menu
      trigger={<IconButton label={`Mais ações de ${title}`} variant="outline" size="sm" className={triggerClassName}><MoreHorizontal aria-hidden /></IconButton>}
      className="ct-menu"
    >
      <MenuLabel>
        <span className="ct-menu-title">{title}</span>
        <span className="ct-menu-sub">{held ? "Tirada do ar pela equipe" : isLive ? "Publicada para os alunos" : "Rascunho, só você vê"}</span>
      </MenuLabel>
      <MenuSeparator />
      <MenuItem icon={<Settings2 aria-hidden />} onSelect={handlers.onOpenBuilder}>Editar conteúdo</MenuItem>
      <MenuItem icon={<Pencil aria-hidden />} onSelect={handlers.onOpenEdit}>Editar detalhes</MenuItem>
      <MenuItem icon={<BarChart3 aria-hidden />} onSelect={handlers.onOpenAnalytics}>Ver análises</MenuItem>
      <MenuItem icon={isLive ? <EyeOff aria-hidden /> : <Eye aria-hidden />} onSelect={handlers.onTogglePublish}>{isLive ? "Despublicar" : "Publicar"}</MenuItem>
      {isLive && (
        <>
          <MenuSeparator />
          <MenuItem icon={<Copy aria-hidden />} onSelect={handlers.onCopyLink}>Copiar link da área</MenuItem>
          <MenuItem icon={<ExternalLink aria-hidden />} onSelect={handlers.onOpenPreview}>Ver como aluno</MenuItem>
        </>
      )}
      <MenuSeparator />
      <MenuItem tone="danger" icon={<Trash2 aria-hidden />} onSelect={handlers.onDelete}>Excluir área</MenuItem>
    </Menu>
  );
}
