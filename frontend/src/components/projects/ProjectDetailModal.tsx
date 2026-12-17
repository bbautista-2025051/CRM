import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  Download,
  File as FileIcon,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  ListChecks,
  MessageSquare,
  Phone,
  Pencil,
  Plus,
  Ticket as TicketIcon,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorState } from '@/components/ui/ErrorState';
import { Avatar } from '@/components/ui/Avatar';
import { ProjectStatusBadge } from '@/components/ui/StatusBadges';
import { useAuth } from '@/providers/AuthProvider';
import { useConfirm } from '@/providers/ConfirmProvider';
import { useToast } from '@/providers/ToastProvider';
import { projectsApi, ticketsApi, financeApi, unwrap } from '@/lib/endpoints';
import { ApiError } from '@/lib/api';
import { canEditProjectFields, isAdmin } from '@/lib/permissions';
import { cn } from '@/lib/cn';
import { formatBytes, formatDate, formatDateTime, formatMoney } from '@/lib/format';
import type { ProjectComment, ProjectFile, ProjectStatus, ProjectTask } from '@/types';
import { TaskFormModal } from '@/components/projects/TaskFormModal';

const extFromName = (name: string): string => {
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index + 1).toLowerCase() : '';
};

const FILE_STYLES: Record<string, { icon: typeof FileIcon; tone: string }> = {
  pdf: { icon: FileText, tone: 'bg-rose-500/10 text-rose-500' },
  doc: { icon: FileText, tone: 'bg-blue-500/10 text-blue-500' },
  docx: { icon: FileText, tone: 'bg-blue-500/10 text-blue-500' },
  txt: { icon: FileText, tone: 'bg-slate-500/10 text-slate-400' },
  xls: { icon: FileSpreadsheet, tone: 'bg-emerald-500/10 text-emerald-500' },
  xlsx: { icon: FileSpreadsheet, tone: 'bg-emerald-500/10 text-emerald-500' },
  csv: { icon: FileSpreadsheet, tone: 'bg-emerald-500/10 text-emerald-500' },
  ppt: { icon: FileText, tone: 'bg-amber-500/10 text-amber-500' },
  pptx: { icon: FileText, tone: 'bg-amber-500/10 text-amber-500' },
  jpg: { icon: FileImage, tone: 'bg-violet-500/10 text-violet-500' },
  jpeg: { icon: FileImage, tone: 'bg-violet-500/10 text-violet-500' },
  png: { icon: FileImage, tone: 'bg-violet-500/10 text-violet-500' },
  gif: { icon: FileImage, tone: 'bg-violet-500/10 text-violet-500' },
  webp: { icon: FileImage, tone: 'bg-violet-500/10 text-violet-500' },
  svg: { icon: FileImage, tone: 'bg-violet-500/10 text-violet-500' },
  zip: { icon: FileArchive, tone: 'bg-orange-500/10 text-orange-500' },
  rar: { icon: FileArchive, tone: 'bg-orange-500/10 text-orange-500' },
  '7z': { icon: FileArchive, tone: 'bg-orange-500/10 text-orange-500' },
};

const fileStyle = (file: ProjectFile) =>
  FILE_STYLES[extFromName(file.originalName)] ?? { icon: FileIcon, tone: 'bg-elevated text-muted' };

const TICKET_STAGE_LABELS: Record<string, string> = {
  IN_PROGRESS: 'En progreso',
  ACCEPTED: 'Aceptado',
  REJECTED: 'Rechazado',
};

interface ProjectFieldsDraft {
  preSales: string;
  solution: string;
  status: ProjectStatus;
  phone: string;
}

export const projectNumberLabel = (number?: number | null): string =>
  number ? `PRJ-${String(number).padStart(3, '0')}` : '—';

/** Encabezado centrado del wireframe: TITULO / EMPRESA / MONTO, sin líneas. */
const SheetHeader = ({
  title,
  company,
  amount,
}: {
  title: string;
  company: ReactNode;
  amount: string;
}) => (
  <header className="text-left">
    <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-ink">{title}</h2>
    <p className="mt-1 font-display text-[16px] font-semibold tracking-[-0.01em] text-ink">
      {company}
    </p>
    <p className="mt-1 metric text-[15px] font-semibold text-ink">{amount}</p>
  </header>
);

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="px-4 py-2.5">
    <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
    <div className="mt-1 text-sm text-ink">{children}</div>
  </div>
);

const RowInline = ({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: typeof CalendarDays;
  children: React.ReactNode;
}) => (
  <div className="flex items-center gap-3 px-4 py-2.5">
    {Icon ? <Icon className="h-4 w-4 shrink-0 text-muted" /> : null}
    <div className="min-w-0 flex-1">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
      <div className="mt-0.5 text-sm text-ink">{children}</div>
    </div>
  </div>
);

/** Adjunto en línea, a la par del comentario que lo envió. */
const AttachmentRow = ({
  file,
  onDownload,
  onDelete,
}: {
  file: ProjectFile;
  onDownload?: (file: ProjectFile) => void;
  onDelete?: (file: ProjectFile) => void;
}) => {
  const style = fileStyle(file);
  const Icon = style.icon;
  return (
    <div className="mt-2 flex w-fit items-center gap-3 rounded-[10px] border border-line bg-surface px-2.5 py-2">
      <span
        className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', style.tone)}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium text-ink" title={file.originalName}>
          {file.originalName}
        </p>
        <p className="mt-0.5 text-[11px] text-muted">{formatBytes(file.size)}</p>
      </div>
      <button
        type="button"
        onClick={() => onDownload?.(file)}
        className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
        aria-label={`Descargar ${file.originalName}`}
      >
        <Download className="h-4 w-4" />
      </button>
      {onDelete ? (
        <button
          type="button"
          onClick={() => onDelete(file)}
          className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-rose-500/10 hover:text-rose-500"
          aria-label={`Eliminar ${file.originalName}`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
};

export const ProjectDetailModal = ({
  open,
  onClose,
  projectId,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
}) => {
  const { user } = useAuth();
  const { confirm } = useConfirm();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const admin = isAdmin(user?.role);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [commentDraft, setCommentDraft] = useState('');
  const [fieldsDraft, setFieldsDraft] = useState<ProjectFieldsDraft | null>(null);
  // Archivos subidos que aún no pertenecen a un comentario (pendientes de "Comentar").
  const [stagedFiles, setStagedFiles] = useState<ProjectFile[]>([]);
  // Modal de crear/editar tarea
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTask | null>(null);
  // Modal para asignar un ticket adicional al proyecto
  const [ticketFormOpen, setTicketFormOpen] = useState(false);
  const [ticketAssigneeId, setTicketAssigneeId] = useState('');
  const [ticketError, setTicketError] = useState<string | null>(null);

  const ticketAssignees = useQuery({
    queryKey: ['tickets', 'assignees'],
    queryFn: async () => unwrap(await ticketsApi.assignees()),
    enabled: ticketFormOpen,
  });

  const addTicket = useMutation({
    mutationFn: () => projectsApi.createTicket(projectId as string, ticketAssigneeId),
    onSuccess: () => {
      success('Ticket asignado', 'El ticket se agregó al proyecto.');
      setTicketFormOpen(false);
      setTicketAssigneeId('');
      setTicketError(null);
      void queryClient.invalidateQueries({ queryKey: ['projects', 'detail', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
    onError: (error) => {
      setTicketError(
        error instanceof ApiError ? error.message : 'No se pudo asignar el ticket.',
      );
    },
  });

  const removeTask = useMutation({
    mutationFn: (taskId: string) =>
      projectsApi.removeTask(projectId as string, taskId),
    onSuccess: () => {
      success('Tarea eliminada', 'La tarea se eliminó del proyecto.');
      void queryClient.invalidateQueries({ queryKey: ['projects', 'detail', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (error) => {
      toastError(
        'No se pudo eliminar la tarea',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  useEffect(() => {
    setFieldsDraft(null);
  }, [open, projectId]);

  const query = useQuery({
    queryKey: ['projects', 'detail', projectId],
    queryFn: async () => unwrap(await projectsApi.get(projectId as string)),
    enabled: open && Boolean(projectId),
  });

  const commentsQuery = useQuery({
    queryKey: ['projects', 'comments', projectId],
    queryFn: async () => unwrap(await projectsApi.listComments(projectId as string)),
    enabled: open && Boolean(projectId),
  });

  const canViewFinance =
    user?.role === 'ADMIN' || user?.role === 'GERENTE' || user?.role === 'OPERACIONES';

  const financeQuery = useQuery({
    queryKey: ['finance', 'project', projectId],
    queryFn: async () => unwrap(await financeApi.project(projectId as string)),
    enabled: open && Boolean(projectId) && canViewFinance,
    retry: false,
  });
  const finance = financeQuery.data;

  const updateProject = useMutation({
    mutationFn: async (values: ProjectFieldsDraft) => {
      if (!projectId) throw new Error('No hay un proyecto seleccionado.');
      return unwrap(
        await projectsApi.update(projectId, {
          preSales: values.preSales.trim() || null,
          solution: values.solution.trim() || null,
          status: values.status,
          phone: values.phone.trim() || null,
        }),
      );
    },
    onSuccess: (saved) => {
      success('Proyecto actualizado', 'Los datos del proyecto se guardaron correctamente.');
      setFieldsDraft(null);
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['team'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['projects', 'detail', saved.id] });
    },
    onError: (error) => {
      toastError(
        'No se pudieron guardar los cambios',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const removeFile = useMutation({
    mutationFn: (fileId: string) => projectsApi.removeFile(projectId as string, fileId),
    onError: (error) => {
      toastError(
        'No se pudo eliminar',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const uploadFile = useMutation({
    mutationFn: async (file: File) => {
      setUploadingCount((count) => count + 1);
      return projectsApi.uploadFile(projectId as string, file);
    },
    onSuccess: (response) => {
      const created = response.data as ProjectFile;
      setStagedFiles((current) => [...current, created]);
    },
    onError: (error) => {
      toastError(
        'No se pudo subir el archivo',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
    onSettled: () => {
      setUploadingCount((count) => Math.max(0, count - 1));
    },
  });

  const createComment = useMutation({
    mutationFn: (body: string) =>
      projectsApi.createComment(projectId as string, body, stagedFiles.map((file) => file.id)),
    onSuccess: (response) => {
      success('Comentario agregado', response.data.files?.length ? `${response.data.files.length} archivo(s) adjunto(s).` : undefined);
      setCommentDraft('');
      setStagedFiles([]);
      void queryClient.invalidateQueries({ queryKey: ['projects', 'comments', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'comments'] });
    },
    onError: (error) => {
      toastError(
        'No se pudo agregar el comentario',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const onPickFiles = async (picked: FileList | null) => {
    if (!picked?.length) return;
    for (const file of Array.from(picked)) {
      // Cada archivo se sube de forma secuencial para no saturar la API.
      await uploadFile.mutateAsync(file).catch(() => undefined);
    }
  };

  const onDownloadFile = async (file: ProjectFile) => {
    if (!projectId) return;
    try {
      const blob = await projectsApi.downloadFile(projectId, file.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // El navegador lee el blob de forma asíncrona: revocarlo de inmediato
      // puede cancelar la descarga ("archivo no disponible en el sitio").
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toastError(
        'No se pudo descargar el archivo',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    }
  };

  const onDeleteFile = async (file: ProjectFile) => {
    const accepted = await confirm({
      title: `Eliminar ${file.originalName}`,
      description: 'El archivo se eliminará del comentario. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar archivo',
      variant: 'danger',
    });
    if (accepted) {
      await removeFile.mutateAsync(file.id).catch(() => undefined);
      setStagedFiles((current) => current.filter((item) => item.id !== file.id));
      void queryClient.invalidateQueries({ queryKey: ['projects', 'comments', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'comments'] });
    }
  };

  const removeStagedFile = async (file: ProjectFile) => {
    await removeFile.mutateAsync(file.id).catch(() => undefined);
    setStagedFiles((current) => current.filter((item) => item.id !== file.id));
  };

  const canManageFile = (file: ProjectFile) => admin || file.uploadedById === user?.id;

  const onCloseInternal = () => {
    // Un archivo subido pero no comentado se descarta para dejar registros limpios.
    stagedFiles.forEach((file) => {
      void projectsApi.removeFile(projectId as string, file.id).catch(() => undefined);
    });
    setStagedFiles([]);
    onClose();
  };

  const onSubmitComment = () => {
    const body = commentDraft.trim();
    if (!body) return;
    createComment.mutate(body);
  };

  const project = query.data;
  const comments = commentsQuery.data ?? [];
  const canEditFields = project
    ? canEditProjectFields(user?.role, user?.id, project.managerId)
    : false;

  return (
    <Modal
      open={open}
      onClose={onCloseInternal}
      size="xl"
      fullWindow
      hideHeader
      title="Detalle del proyecto"
      description="Ficha comercial y seguimiento del proyecto."
      footer={
        <Button variant="secondary" onClick={onCloseInternal}>
          Cerrar
        </Button>
      }
    >
      {query.isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner className="h-6 w-6 text-brand" label="Cargando proyecto" />
        </div>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : project ? (
        <div className="space-y-5">
          <SheetHeader
            title={project.name}
            company={
              project.company ? (
                <Link
                  to={`/companies/${project.company.id}`}
                  className="hover:text-brand-strong hover:underline dark:hover:text-brand"
                >
                  {project.company.name}
                </Link>
              ) : (
                'Sin empresa'
              )
            }
            amount={
              project.amount
                ? formatMoney(project.amount, project.currency)
                : 'Sin monto'
            }
          />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {/* Columna izquierda: ficha */}
            <div className="h-fit rounded-xl border border-line bg-elevated/20">
              {canEditFields ? (
                <div className="flex justify-end gap-2 px-4 pt-3">
                  {fieldsDraft ? (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setFieldsDraft(null)}
                        disabled={updateProject.isPending}
                      >
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        leftIcon={<Check className="h-4 w-4" />}
                        onClick={() => updateProject.mutate(fieldsDraft)}
                        loading={updateProject.isPending}
                      >
                        Guardar
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Pencil className="h-4 w-4" />}
                      onClick={() =>
                        setFieldsDraft({
                          preSales: project.preSales ?? '',
                          solution: project.solution ?? '',
                          status: project.status,
                          phone: project.phone ?? '',
                        })
                      }
                    >
                      Editar datos
                    </Button>
                  )}
                </div>
              ) : null}
              <div className="divide-y divide-line">
                <RowInline label="Vendedor">
                  {project.manager ? (
                    <span className="mt-0.5 flex items-center gap-2">
                      <Avatar
                        name={project.manager.name}
                        src={project.manager.avatarUrl}
                        size="xs"
                      />
                      <span className="truncate font-medium">{project.manager.name}</span>
                    </span>
                  ) : (
                    'Sin asignar'
                  )}
                </RowInline>
                <Row label="N.º de proyecto">
                  <span className="font-mono text-[13px] font-semibold">
                    {projectNumberLabel(project.number)}
                  </span>
                </Row>
                <Row label="Preventa">
                  {fieldsDraft ? (
                    <Input
                      aria-label="Preventa"
                      maxLength={160}
                      disabled={updateProject.isPending}
                      value={fieldsDraft.preSales}
                      onChange={(event) =>
                        setFieldsDraft({ ...fieldsDraft, preSales: event.target.value })
                      }
                    />
                  ) : (
                    project.preSales || 'Sin preventa'
                  )}
                </Row>
                <Row label="Solución">
                  {fieldsDraft ? (
                    <Textarea
                      aria-label="Solución"
                      rows={3}
                      maxLength={4000}
                      disabled={updateProject.isPending}
                      value={fieldsDraft.solution}
                      onChange={(event) =>
                        setFieldsDraft({ ...fieldsDraft, solution: event.target.value })
                      }
                    />
                  ) : project.solution ? (
                    <span className="block whitespace-pre-line leading-6">{project.solution}</span>
                  ) : (
                    'Sin solución'
                  )}
                </Row>

                <RowInline label="Estado">
                  {fieldsDraft ? (
                    <Select
                      aria-label="Estado"
                      disabled={updateProject.isPending}
                      value={fieldsDraft.status}
                      onChange={(event) =>
                        setFieldsDraft({
                          ...fieldsDraft,
                          status: event.target.value as ProjectStatus,
                        })
                      }
                    >
                      <option value="ON_HOLD">En espera</option>
                      <option value="IN_PROGRESS">En proceso</option>
                      <option value="COMPLETED">Finalizado</option>
                      <option value="CANCELLED">Cancelado</option>
                    </Select>
                  ) : (
                    <ProjectStatusBadge status={project.status} />
                  )}
                </RowInline>
                <RowInline label="Teléfono" icon={Phone}>
                  {fieldsDraft ? (
                    <Input
                      aria-label="Teléfono"
                      type="tel"
                      maxLength={40}
                      disabled={updateProject.isPending}
                      value={fieldsDraft.phone}
                      onChange={(event) =>
                        setFieldsDraft({ ...fieldsDraft, phone: event.target.value })
                      }
                    />
                  ) : (
                    project.phone || 'Sin teléfono'
                  )}
                </RowInline>
                <RowInline label="Inicio" icon={CalendarDays}>
                  {formatDate(project.startDate)}
                </RowInline>
                <RowInline label="Entrega" icon={CalendarDays}>
                  {formatDate(project.dueDate)}
                </RowInline>
              </div>
            </div>

            {/* Columna derecha: comentario nuevo + historial con adjuntos en línea */}
            <div className="space-y-5">
              <div className="rounded-xl border border-line bg-elevated/20 p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={user?.name ?? ''} src={user?.avatarUrl} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="project-comment"
                      className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted"
                    >
                      Comentario para agregar
                    </label>
                    <textarea
                      id="project-comment"
                      value={commentDraft}
                      onChange={(event) => setCommentDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                          event.preventDefault();
                          onSubmitComment();
                        }
                      }}
                      rows={3}
                      maxLength={4000}
                      placeholder="Comentario para agregar…"
                      className="mt-2 w-full resize-none rounded-[10px] border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />

                    {/* Archivos pendientes, a la par del comentario */}
                    {stagedFiles.length > 0 ? (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {stagedFiles.map((file) => (
                          <li
                            key={file.id}
                            className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] text-ink"
                          >
                            <span className="max-w-[160px] truncate" title={file.originalName}>
                              {file.originalName}
                            </span>
                            <span className="text-[11px] text-muted">{formatBytes(file.size)}</span>
                            <button
                              type="button"
                              onClick={() => void removeStagedFile(file)}
                              className="focus-ring -mr-1 rounded-full p-1 text-muted transition hover:bg-rose-500/10 hover:text-rose-500"
                              aria-label={`Quitar ${file.originalName}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <div className="mt-2 flex items-center justify-end gap-1.5">
                      {uploadingCount > 0 ? (
                        <span className="mr-auto inline-flex items-center gap-2 text-xs text-muted">
                          Subiendo {uploadingCount} archivo{uploadingCount === 1 ? '' : 's'}…
                        </span>
                      ) : null}
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(event) => {
                          void onPickFiles(event.target.files);
                          event.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingCount > 0}
                        aria-label="Agregar archivos"
                        title="Agregar archivos"
                        className="focus-ring flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition hover:border-brand/40 hover:text-brand disabled:pointer-events-none disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <Button
                        size="sm"
                        onClick={onSubmitComment}
                        disabled={!commentDraft.trim()}
                        loading={createComment.isPending}
                      >
                        Comentar
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-line bg-elevated/20">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Historial de comentarios
                  </p>
                  <span className="text-xs text-muted">{comments.length}</span>
                </div>
                {comments.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[13px] leading-5 text-muted">
                    Sin comentarios todavía. Escribe el primero arriba para dejar registro del
                    seguimiento.
                  </p>
                ) : (
                  <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
                    {comments.map((comment: ProjectComment) => (
                      <li key={comment.id} className="flex items-start gap-3 px-4 py-3.5">
                        <Avatar
                          name={comment.author?.name ?? 'Usuario'}
                          src={comment.author?.avatarUrl ?? null}
                          size="sm"
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-semibold text-ink">
                              {comment.author?.name ?? 'Usuario'}
                            </span>
                            <span className="text-[11px] text-muted">
                              {formatDateTime(comment.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 whitespace-pre-line text-[13px] leading-5 text-ink">
                            {comment.body}
                          </p>
                          {comment.files?.length ? (
                            <div>
                              {comment.files.map((file) => (
                                <AttachmentRow
                                  key={file.id}
                                  file={file}
                                  onDownload={(selected) => void onDownloadFile(selected)}
                                  onDelete={canManageFile(file) ? (selected) => void onDeleteFile(selected) : undefined}
                                />
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Sección de tareas del proyecto - ancho completo */}
          <div className="rounded-xl border border-line bg-elevated/20">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Tareas del proyecto
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {project.taskCounts?.completed ?? 0}/{project.taskCounts?.total ?? 0} completadas
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setEditingTask(null);
                  setTaskFormOpen(true);
                }}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Nueva tarea
              </Button>
            </div>
            {project.tasks?.length ? (
              <ul className="divide-y divide-line">
                {project.tasks.map((task) => (
                  <li key={task.id} className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink truncate">
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        {task.assignee ? (
                          <>
                            <Avatar
                              name={task.assignee.name}
                              src={task.assignee.avatarUrl}
                              size="xs"
                              className="shrink-0"
                            />
                            <span className="truncate">Supervisor: {task.assignee.name}</span>
                          </>
                        ) : (
                          <span>Supervisor: sin asignar</span>
                        )}
                        {task.isExternalContractor || task.contractorName ? (
                          <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                            {task.isExternalContractor ? 'Contratista externo' : 'Contratista'}:{' '}
                            {task.contractorName || 'Sin nombre'}
                          </span>
                        ) : null}
                        {task.dueDate && (
                          <>
                            <CalendarDays className="h-3 w-3 shrink-0" />
                            <span>{formatDate(task.dueDate)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          task.status === 'COMPLETED'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                            : task.status === 'IN_PROGRESS'
                              ? 'bg-brand/10 text-brand-strong dark:bg-brand/20 dark:text-brand'
                              : 'bg-muted/50 text-muted'
                        }`}
                      >
                        {task.status === 'COMPLETED'
                          ? 'Completada'
                          : task.status === 'IN_PROGRESS'
                            ? 'En proceso'
                            : 'Pendiente'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/team/task/${task.id}`)}
                          className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
                          aria-label={`Ver comentarios y bitácora de ${task.title}`}
                          title="Comentarios y bitácora"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(task);
                            setTaskFormOpen(true);
                          }}
                          className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
                          aria-label={`Editar tarea ${task.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void confirm({
                              title: `Eliminar tarea "${task.title}"`,
                              description: 'Esta acción no se puede deshacer.',
                              confirmLabel: 'Eliminar tarea',
                              variant: 'danger',
                            }).then((accepted) => {
                              if (accepted) {
                                removeTask.mutate(task.id);
                              }
                            });
                          }}
                          className="focus-ring rounded-md p-1.5 text-muted transition hover:bg-rose-500/10 hover:text-rose-500"
                          aria-label={`Eliminar tarea ${task.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-4 py-8 text-center">
                <ListChecks className="h-8 w-8 mx-auto text-muted/50 mb-2" />
                <p className="text-sm text-muted">No hay tareas todavía</p>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditingTask(null);
                    setTaskFormOpen(true);
                  }}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  Crear primera tarea
                </Button>
              </div>
            )}
          </div>

          {/* Resumen financiero del proyecto (Finanzas) */}
          {canViewFinance ? (
            <div className="rounded-xl border border-line bg-elevated/20">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Finanzas del proyecto
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Contratado, facturado, cobrado y rentabilidad del año en curso.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(`/finanzas/proyectos?proyecto=${project.id}`)}
                >
                  Ver en Finanzas
                </Button>
              </div>
              {financeQuery.isLoading ? (
                <div className="flex justify-center py-6">
                  <Spinner className="h-5 w-5 text-brand" label="Cargando finanzas" />
                </div>
              ) : finance?.metrics ? (
                <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    ['Contratado', finance.metrics.contracted],
                    ['Facturado', finance.metrics.invoiced],
                    ['Cobrado', finance.metrics.collected],
                    ['Pendiente', finance.metrics.pending],
                    ['Costos', finance.metrics.directCosts + finance.metrics.expenses],
                    ['Utilidad', finance.metrics.netProfit],
                  ].map(([label, value]) => (
                    <div key={label as string} className="bg-surface px-4 py-3">
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                        {label}
                      </p>
                      <p className="mt-1 metric text-sm font-semibold text-ink">
                        {formatMoney(value as number, 'GTQ')}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-4 py-6 text-center">
                  <p className="text-sm text-muted">
                    Sin movimientos financieros registrados para este proyecto.
                  </p>
                </div>
              )}
            </div>
          ) : null}

          {/* Sección de tickets del proyecto - ancho completo */}
          <div className="rounded-xl border border-line bg-elevated/20">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Tickets del proyecto
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {project.tickets?.length ?? 0} ticket(s) asignado(s)
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setTicketError(null);
                  setTicketFormOpen(true);
                }}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Agregar ticket
              </Button>
            </div>
            {project.tickets?.length ? (
              <ul className="divide-y divide-line">
                {project.tickets.map((ticket) => (
                  <li
                    key={ticket.id}
                    className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <TicketIcon className="h-4 w-4 shrink-0 text-brand" />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-semibold text-ink">
                          {ticket.ticketNumber}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                          {ticket.assignee ? (
                            <>
                              <Avatar
                                name={ticket.assignee.name}
                                src={ticket.assignee.avatarUrl}
                                size="xs"
                                className="shrink-0"
                              />
                              <span className="truncate">{ticket.assignee.name}</span>
                            </>
                          ) : (
                            <span>Sin asignar</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          ticket.stage === 'ACCEPTED'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                            : ticket.stage === 'REJECTED'
                              ? 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400'
                              : 'bg-brand/10 text-brand-strong dark:bg-brand/20 dark:text-brand'
                        }`}
                      >
                        {TICKET_STAGE_LABELS[ticket.stage] ?? ticket.stage}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onCloseInternal();
                          navigate(`/tickets/${ticket.id}`);
                        }}
                      >
                        Ver ticket
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-4 py-8 text-center">
                <TicketIcon className="mx-auto mb-2 h-8 w-8 text-muted/50" />
                <p className="text-sm text-muted">Este proyecto aún no tiene tickets</p>
              </div>
            )}
          </div>
        </div>
      ) : null}
      {projectId && (
        <TaskFormModal
          open={taskFormOpen}
          onClose={() => setTaskFormOpen(false)}
          projectId={projectId}
          task={editingTask}
        />
      )}
      <Modal
        open={ticketFormOpen}
        onClose={() => setTicketFormOpen(false)}
        title="Agregar ticket al proyecto"
        description="Elige a la persona responsable. Puedes agregar todos los tickets que necesites."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setTicketFormOpen(false)}
              disabled={addTicket.isPending}
            >
              Cancelar
            </Button>
            <Button
              onClick={() => addTicket.mutate()}
              disabled={!ticketAssigneeId}
              loading={addTicket.isPending}
              leftIcon={<TicketIcon className="h-4 w-4" />}
            >
              Asignar ticket
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {ticketError ? (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-400">
              {ticketError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="project-ticket-assignee"
              className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted"
            >
              Responsable del ticket
            </label>
            <Select
              id="project-ticket-assignee"
              className="mt-1.5"
              value={ticketAssigneeId}
              onChange={(event) => setTicketAssigneeId(event.target.value)}
            >
              <option value="">Selecciona un integrante</option>
              {(ticketAssignees.data ?? []).map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Modal>
    </Modal>
  );
};
