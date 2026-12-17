import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ListChecks, Send } from 'lucide-react';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useAuth } from '@/providers/AuthProvider';
import { activityApi, teamApi, unwrap } from '@/lib/endpoints';
import { canManageTeamTasks } from '@/lib/permissions';
import { formatDate, formatDateTime } from '@/lib/format';
import { PROJECT_STATUS_LABELS, ROLE_LABELS } from '@/lib/labels';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { Alert } from '@/components/ui/Alert';
import { Textarea } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import type { BadgeTone } from '@/components/ui/Badge';
import type { ActivityLog, ProjectComment, ProjectTask, ProjectStatus, TaskStatus } from '@/types';

const PROJECT_STATUS_TONES: Record<ProjectStatus, BadgeTone> = {
  ON_HOLD: 'warning',
  IN_PROGRESS: 'info',
  COMPLETED: 'success',
  CANCELLED: 'danger',
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En proceso',
  COMPLETED: 'Completada',
};

const STATUS_TONES: Record<TaskStatus, BadgeTone> = {
  PENDING: 'brand',
  IN_PROGRESS: 'info',
  COMPLETED: 'success',
};

export const TaskDetailPage = () => {
  usePageTitle('Detalle de tarea');
  const { taskId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [task, setTask] = useState<
    | (ProjectTask & {
        project: NonNullable<ProjectTask['project']>;
        assignee: NonNullable<ProjectTask['assignee']>;
      })
    | null
  >(null);
  const [editing, setEditing] = useState(false);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    assigneeId: '',
    contractorName: '',
    isExternalContractor: false,
    status: 'PENDING' as TaskStatus,
    dueDate: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const canEdit = canManageTeamTasks(user?.role);
  const isAssignee = task ? task.assigneeId === user?.id : false;
  const canChangeStatus = isAssignee || canEdit;

  const loadTask = async () => {
    if (!taskId) return;
    try {
      setIsLoading(true);
      const data = unwrap(
        await teamApi.getTask(taskId),
      ) as ProjectTask & {
        project: NonNullable<ProjectTask['project']>;
        assignee: NonNullable<ProjectTask['assignee']>;
      };
      setTask(data);
      const [commentsData, activityData] = await Promise.all([
        teamApi.listTaskComments(taskId).then((res) => unwrap(res)).catch(() => []),
        activityApi
          .list({ entityType: 'TASK', entityId: taskId })
          .then((res) => unwrap(res))
          .catch(() => []),
      ]);
      setComments(commentsData);
      setActivity(activityData);

      setFormData({
        title: data.title ?? '',
        description: data.description ?? '',
        assigneeId: data.assigneeId ?? '',
        contractorName: data.contractorName ?? '',
        isExternalContractor: data.isExternalContractor ?? false,
        status: data.status,
        dueDate: data.dueDate?.slice(0, 10) ?? '',
      });
    } catch (error: any) {
      setFormError(error?.message ?? 'No se pudo cargar la tarea.');
    } finally {
      setIsLoading(false);
    }
  };

  const loadActivity = async () => {
    if (!taskId) return;
    activityApi
      .list({ entityType: 'TASK', entityId: taskId })
      .then((res) => setActivity(unwrap(res)))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadTask();
  }, [taskId]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!taskId || !task) return;

    try {
      const payload: Record<string, unknown> = {};
      if (formData.title.trim()) payload['title'] = formData.title.trim();
      if (formData.description !== undefined)
        payload['description'] = formData.description.trim() || null;
      if (formData.assigneeId) payload['assigneeId'] = formData.assigneeId;
      payload['contractorName'] = formData.contractorName.trim() || null;
      payload['isExternalContractor'] = formData.isExternalContractor;
      if (formData.status) payload['status'] = formData.status;
      if (formData.dueDate !== undefined) payload['dueDate'] = formData.dueDate || null;

      const data = unwrap(
        await teamApi.updateTask(task.project.id, taskId, payload),
      ) as typeof task & object;
      setTask(data);
      setFormData({
        title: data.title ?? '',
        description: data.description ?? '',
        assigneeId: data.assigneeId ?? '',
        contractorName: data.contractorName ?? '',
        isExternalContractor: data.isExternalContractor ?? false,
        status: data.status,
        dueDate: data.dueDate?.slice(0, 10) ?? '',
      });
      setEditing(false);
      setFormError(null);
      void loadActivity();
    } catch (error: any) {
      setFormError(error?.message ?? 'No se pudo actualizar la tarea.');
    }
  };

  const handleStatusChange = async (nextStatus: TaskStatus) => {
    if (!taskId || !task) return;
    try {
      const data = unwrap(
        await teamApi.updateTask(task.project.id, taskId, {
          status: nextStatus,
        }),
      ) as typeof task & object;
      setTask(data);
      setFormData((prev) => ({ ...prev, status: data.status }));
      setFormError(null);
      void loadActivity();
    } catch (error: any) {
      setFormError(error?.message ?? 'No se pudo cambiar el estado.');
    }
  };

  const handleAddComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!taskId || !commentDraft.trim()) return;
    setCommentSaving(true);
    setCommentError(null);
    try {
      const created = unwrap(await teamApi.createTaskComment(taskId, commentDraft.trim()));
      setComments((current) => [...current, created]);
      setCommentDraft('');
    } catch (error: any) {
      setCommentError(error?.message ?? 'No se pudo agregar el comentario.');
    } finally {
      setCommentSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-brand" />
      </div>
    );
  }

  if (formError) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <ErrorState error={new Error(formError)} onRetry={() => loadTask()} />
      </div>
    );
  }

  if (!task) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <EmptyState
          icon={ListChecks}
          title="Tarea no encontrada"
          description="No se pudo encontrar la tarea solicitada."
          action={
            <Button variant="secondary" onClick={() => navigate('/team')}>
              Volver al equipo
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Detalle de la tarea"
        description={`Tarea de ${task.project.name}`}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/team')}
            leftIcon={<ArrowLeft className="h-4 w-4" />}
          >
            Volver al equipo
          </Button>
        }
      />

      <Card>
        <CardHeader
          title={task.title}
          description={task.description ?? 'Sin descripción.'}
          action={
            <Badge tone={STATUS_TONES[task.status as TaskStatus]}>
              {STATUS_LABELS[task.status as TaskStatus]}
            </Badge>
          }
        />

        <CardBody className="pt-3">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Supervisor
              </p>
              <div className="mt-1 flex items-center gap-2">
                <Avatar
                  name={task.assignee?.name ?? 'Sin asignar'}
                  src={task.assignee?.avatarUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">
                    {task.assignee?.name ?? 'Sin asignar'}
                  </p>
                  {task.assignee ? (
                    <>
                      <p className="truncate text-[11px] text-muted">
                        {task.assignee.email}
                      </p>
                      <Badge tone="neutral">
                        {ROLE_LABELS[task.assignee.role as keyof typeof ROLE_LABELS] ??
                          task.assignee.role}
                      </Badge>
                    </>
                  ) : null}
                </div>
              </div>
              {task.contractorName || task.isExternalContractor ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge tone={task.isExternalContractor ? 'warning' : 'neutral'}>
                    {task.isExternalContractor ? 'Contratista externo' : 'Contratista'}
                  </Badge>
                  <span className="text-xs text-muted">
                    {task.contractorName || 'Sin nombre'}
                  </span>
                </div>
              ) : null}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Proyecto
              </p>
              <p className="mt-1 text-[13px] font-medium text-ink">
                {task.project.name}
              </p>
              <Badge tone={PROJECT_STATUS_TONES[task.project.status as ProjectStatus] ?? 'neutral'}>
                {PROJECT_STATUS_LABELS[task.project.status as ProjectStatus] ??
                  task.project.status}
              </Badge>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Fecha límite
              </p>
              <p className="mt-1 text-[13px] font-medium text-ink">
                {task.dueDate ? formatDate(task.dueDate) : 'Sin fecha'}
              </p>
            </div>
          </div>

          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted">
              Bitácora de estados
            </p>
            {activity.filter((item) => item.action === 'STATUS_CHANGE').length ? (
              <ul className="space-y-2.5">
                {activity
                  .filter((item) => item.action === 'STATUS_CHANGE')
                  .map((item) => (
                    <li key={item.id} className="rounded-lg border border-line bg-elevated/20 px-3 py-2.5">
                      <p className="text-xs leading-5 text-ink">{item.description}</p>
                      <p className="mt-1 text-[10px] text-muted">
                        {item.user?.name ? `${item.user.name} · ` : ''}
                        {formatDateTime(item.createdAt)}
                      </p>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">
                Aún no hay cambios de estado registrados para esta tarea.
              </p>
            )}
          </div>
        </CardBody>
      </Card>

      {canEdit && (
        <Card>
          <CardHeader
            title="Editar tarea"
            description="Modifica los datos de la tarea. Los cambios se guardan al enviar."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setEditing(!editing)}
              >
                {editing ? 'Cancelar' : 'Editar'}
              </Button>
            }
          />
          {editing && (
            <CardBody className="pt-3">
              {formError ? (
                <Alert variant="error" onClose={() => setFormError(null)}>
                  {formError}
                </Alert>
              ) : null}
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="label">Título de la tarea</label>
                    <input
                      className="input-base w-full"
                      value={formData.title}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, title: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="label">Estado</label>
                    <select
                      className="input-base w-full"
                      value={formData.status}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          status: e.target.value as TaskStatus,
                        }))
                      }
                    >
                      <option value="PENDING">Pendiente</option>
                      <option value="IN_PROGRESS">En proceso</option>
                      <option value="COMPLETED">Completada</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Supervisor</label>
                    <select
                      className="input-base w-full"
                      value={formData.assigneeId}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          assigneeId: e.target.value,
                        }))
                      }
                    >
                      <option value={task.assigneeId}>
                        {task.assignee?.name ?? 'Supervisor'} (actual)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Fecha límite</label>
                    <input
                      type="date"
                      className="input-base w-full"
                      value={formData.dueDate}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, dueDate: e.target.value }))
                      }
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-elevated/20 p-3.5 space-y-3">
                  <label className="flex items-center justify-between gap-3 text-sm font-medium text-ink">
                    <span>Contratista externo</span>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand"
                      checked={formData.isExternalContractor}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          isExternalContractor: e.target.checked,
                        }))
                      }
                    />
                  </label>
                  <div>
                    <label className="label">Nombre del contratista</label>
                    <input
                      className="input-base w-full"
                      value={formData.contractorName}
                      placeholder="Nombre del contratista"
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          contractorName: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Descripción</label>
                  <textarea
                    className="input-base w-full resize-y"
                    rows={3}
                    value={formData.description}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  leftIcon={<ListChecks className="h-4 w-4" />}
                >
                  Guardar cambios
                </Button>
              </form>
            </CardBody>
          )}
        </Card>
      )}

      {canChangeStatus && !canEdit && (
        <Card>
          <CardHeader
            title="Estado de tu tarea"
            description="Actualiza el estado de tu tarea asignada."
          />
          <CardBody className="pt-3">
            <div className="flex flex-wrap gap-2">
              {(['PENDING', 'IN_PROGRESS', 'COMPLETED'] as TaskStatus[]).map(
                (status) => (
                  <Button
                    key={status}
                    variant="secondary"
                    size="sm"
                    disabled={task.status === status}
                    onClick={() => handleStatusChange(status)}
                  >
                    {STATUS_LABELS[status]}
                  </Button>
                ),
              )}
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Comentarios de la tarea"
          description="Deja registro o seguimiento sobre esta tarea."
        />
        <CardBody className="space-y-4">
          {comments.length ? (
            <ul className="space-y-3">
              {comments.map((comment) => (
                <li key={comment.id} className="rounded-lg border border-line bg-elevated/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        name={comment.author?.name ?? 'Usuario'}
                        src={comment.author?.avatarUrl}
                        size="xs"
                      />
                      <span className="truncate text-xs font-medium text-ink">
                        {comment.author?.name ?? 'Usuario'}
                      </span>
                    </div>
                    <span className="text-[10px] text-muted">
                      {formatDateTime(comment.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">
                    {comment.body}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">Sin comentarios todavía.</p>
          )}

          <form onSubmit={handleAddComment} className="space-y-2">
            {commentError ? (
              <Alert variant="error" onClose={() => setCommentError(null)}>
                {commentError}
              </Alert>
            ) : null}
            <Textarea
              rows={3}
              placeholder="Escribe un comentario…"
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value)}
            />
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                loading={commentSaving}
                disabled={!commentDraft.trim()}
                leftIcon={<Send className="h-3.5 w-3.5" />}
              >
                Comentar
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
};
