import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Laptop,
  Monitor,
  Moon,
  Palette,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Unlink,
  UserRound,
} from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { useToast } from '@/providers/ToastProvider';
import { useConfirm } from '@/providers/ConfirmProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { brand } from '@/config/brand';
import { useProfile, useSessions } from '@/hooks/queries';
import { authApi, settingsApi, telegramApi } from '@/lib/endpoints';
import { ApiError, getFieldErrors } from '@/lib/api';
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordValues,
  type ProfileValues,
} from '@/lib/validation';
import { formatDate, formatDateTime } from '@/lib/format';
import { ROLE_LABELS, THEME_LABELS } from '@/lib/labels';
import { cn } from '@/lib/cn';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Tabs } from '@/components/ui/Tabs';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { UserStatusBadge } from '@/components/ui/StatusBadges';
import { Avatar } from '@/components/ui/Avatar';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import type { ThemePreference, UserStatus } from '@/types';

type TabValue = 'profile' | 'security' | 'preferences' | 'sessions' | 'google' | 'telegram';

const TABS: Array<{ value: TabValue; label: string }> = [
  { value: 'profile', label: 'Perfil' },
  { value: 'security', label: 'Seguridad' },
  { value: 'preferences', label: 'Preferencias' },
  { value: 'sessions', label: 'Sesiones' },
  { value: 'google', label: 'Google' },
  { value: 'telegram', label: 'Telegram' },
];

const themeOptions: Array<{
  value: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    value: 'LIGHT',
    label: 'Claro',
    description: 'Interfaz luminosa para entornos con buena luz.',
    icon: Sun,
  },
  {
    value: 'DARK',
    label: 'Oscuro',
    description: 'Reduce la fatiga visual en jornadas largas.',
    icon: Moon,
  },
  {
    value: 'SYSTEM',
    label: 'Sistema',
    description: 'Sigue automáticamente la preferencia del equipo.',
    icon: Laptop,
  },
];

const describeAgent = (userAgent: string | null): { label: string; mobile: boolean } => {
  if (!userAgent) return { label: 'Dispositivo desconocido', mobile: false };
  const browser = /Edg\//i.test(userAgent)
    ? 'Edge'
    : /Firefox\//i.test(userAgent)
      ? 'Firefox'
      : /Chrome\//i.test(userAgent)
        ? 'Chrome'
        : /Safari\//i.test(userAgent)
          ? 'Safari'
          : 'Navegador';
  const os = /Windows/i.test(userAgent)
    ? 'Windows'
    : /Android/i.test(userAgent)
      ? 'Android'
      : /iPhone|iPad|iPod/i.test(userAgent)
        ? 'iOS'
        : /Mac OS X/i.test(userAgent)
          ? 'macOS'
          : /Linux/i.test(userAgent)
            ? 'Linux'
            : 'Sistema desconocido';
  return {
    label: `${browser} · ${os}`,
    mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent),
  };
};

export const SettingsPage = () => {
  usePageTitle('Configuración');
  const { user, updateUser } = useAuth();
  const { preference, setPreference } = useTheme();
  const { success, error: toastError, info } = useToast();
  const { confirm } = useConfirm();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const profileQuery = useProfile();
  const sessionsQuery = useSessions();
  const profile = profileQuery.data;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const tabParam = searchParams.get('tab');
  const initialTab = TABS.some((item) => item.value === tabParam)
    ? (tabParam as TabValue)
    : 'profile';
  const [tab, setTab] = useState<TabValue>(initialTab);

  useEffect(() => {
    if (tabParam && TABS.some((item) => item.value === tabParam)) {
      setTab(tabParam as TabValue);
    }
  }, [tabParam]);

  const changeTab = (next: TabValue) => {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const currentUser = profile?.user ?? user;

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: currentUser?.name ?? '', phone: currentUser?.phone ?? '' },
  });

  useEffect(() => {
    if (currentUser?.name) {
      profileForm.reset({
        name: currentUser.name,
        phone: currentUser.phone ?? '',
      });
    }
    // Solo sincroniza cuando cambian los datos del servidor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.name, currentUser?.phone]);

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const refreshProfile = () => {
    void queryClient.invalidateQueries({ queryKey: ['settings', 'profile'] });
  };

  const updateProfile = useMutation({
    mutationFn: async (values: ProfileValues) =>
      settingsApi.updateProfile({ name: values.name, phone: values.phone }),
    onSuccess: (response) => {
      updateUser(response.data.user);
      success('Perfil actualizado', response.message);
      refreshProfile();
    },
    onError: (error) => {
      toastError(
        'No se pudo guardar',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const uploadAvatar = useMutation({
    mutationFn: (file: File) => settingsApi.uploadAvatar(file),
    onSuccess: (response) => {
      updateUser(response.data.user);
      success('Foto actualizada', response.message);
      refreshProfile();
    },
    onError: (error) => {
      toastError(
        'No se pudo subir la imagen',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const removeAvatar = useMutation({
    mutationFn: () => settingsApi.deleteAvatar(),
    onSuccess: (response) => {
      updateUser(response.data.user);
      success('Foto eliminada', response.message);
      refreshProfile();
    },
    onError: (error) => {
      toastError(
        'No se pudo eliminar la foto',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const telegramQuery = useQuery({
    queryKey: ['settings', 'telegram'],
    queryFn: () => telegramApi.status(),
  });
  const telegram = telegramQuery.data?.data;

  const unlinkTelegram = useMutation({
    mutationFn: () => telegramApi.unlink(),
    onSuccess: (response) => {
      success('Telegram desvinculado', response.message);
      void queryClient.invalidateQueries({ queryKey: ['settings', 'telegram'] });
      refreshProfile();
    },
    onError: (error) => {
      toastError(
        'No se pudo desvincular',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const testTelegram = useMutation({
    mutationFn: () => telegramApi.test(),
    onSuccess: (response) => {
      success('Mensaje enviado', response.message);
    },
    onError: (error) => {
      toastError(
        'No se pudo enviar la prueba',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const onSelectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toastError('Formato no válido', 'Solo se permiten imágenes JPG, PNG o WebP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toastError('Imagen demasiado grande', 'El tamaño máximo es 10 MB.');
      return;
    }
    uploadAvatar.mutate(file);
  };

  const onDeleteAvatar = async () => {
    const accepted = await confirm({
      title: 'Eliminar foto de perfil',
      description: 'Se quitará tu imagen actual y se mostrarán tus iniciales.',
      confirmLabel: 'Eliminar foto',
      variant: 'danger',
    });
    if (accepted) removeAvatar.mutate();
  };

  const changePassword = useMutation({
    mutationFn: async (values: ChangePasswordValues) =>
      authApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    onSuccess: (response) => {
      updateUser(response.data.user);
      passwordForm.reset();
      setPasswordError(null);
      success(
        'Contraseña actualizada',
        'Se cerraron las demás sesiones por seguridad.',
      );
      refreshProfile();
      void queryClient.invalidateQueries({ queryKey: ['settings', 'sessions'] });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        const fields = getFieldErrors(error.details);
        let applied = false;
        if (fields.currentPassword) {
          passwordForm.setError('currentPassword', { message: fields.currentPassword });
          applied = true;
        }
        if (fields.newPassword) {
          passwordForm.setError('newPassword', { message: fields.newPassword });
          applied = true;
        }
        setPasswordError(applied ? null : error.message);
      } else {
        setPasswordError('No se pudo actualizar la contraseña.');
      }
    },
  });

  const updatePreferences = useMutation({
    mutationFn: (next: ThemePreference) => settingsApi.updatePreferences(next),
    onSuccess: (response, next) => {
      updateUser(response.data.user);
      setPreference(next, true);
      success('Preferencias guardadas', `Tema ${THEME_LABELS[next].toLowerCase()} aplicado.`);
      refreshProfile();
    },
    onError: (error) => {
      setPreference(profile?.user.themePreference ?? 'SYSTEM', true);
      toastError(
        'No se pudo guardar el tema',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const selectTheme = (next: ThemePreference) => {
    if (next === preference || updatePreferences.isPending) return;
    setPreference(next, true);
    updatePreferences.mutate(next);
  };

  const revokeSessions = useMutation({
    mutationFn: () => settingsApi.revokeOtherSessions(),
    onSuccess: (response) => {
      success('Sesiones cerradas', response.message);
      void queryClient.invalidateQueries({ queryKey: ['settings', 'sessions'] });
    },
    onError: (error) => {
      toastError(
        'No se pudieron cerrar las sesiones',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const onRevokeSessions = async () => {
    const accepted = await confirm({
      title: 'Cerrar las demás sesiones',
      description:
        'Se cerrará la sesión en todos los demás dispositivos. Tu sesión actual se mantiene.',
      confirmLabel: 'Cerrar otras sesiones',
      variant: 'danger',
    });
    if (accepted) revokeSessions.mutate();
  };

  const linkGoogle = useMutation({
    mutationFn: (credential: string) => settingsApi.linkGoogle(credential),
    onSuccess: (response) => {
      updateUser(response.data.user);
      success('Google vinculado', response.message);
      refreshProfile();
    },
    onError: (error) => {
      toastError(
        'No se pudo vincular Google',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const unlinkGoogle = useMutation({
    mutationFn: () => settingsApi.unlinkGoogle(),
    onSuccess: (response) => {
      updateUser(response.data.user);
      success('Google desvinculado', response.message);
      refreshProfile();
    },
    onError: (error) => {
      toastError(
        'No se pudo desvincular Google',
        error instanceof ApiError ? error.message : 'Inténtalo de nuevo.',
      );
    },
  });

  const onUnlinkGoogle = async () => {
    if (!currentUser) return;
    if (!currentUser.hasPassword) {
      toastError(
        'No puedes desvincular Google',
        'Primero establece una contraseña para no perder el acceso.',
      );
      return;
    }
    const accepted = await confirm({
      title: 'Desvincular Google',
      description:
        'Dejarás de poder iniciar sesión con Google. Podrás seguir entrando con tu correo y contraseña.',
      confirmLabel: 'Desvincular',
      variant: 'danger',
    });
    if (accepted) unlinkGoogle.mutate();
  };

  const sessions = sessionsQuery.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Configuración"
        description="Administra tu perfil, la seguridad de la cuenta y tus preferencias de trabajo."
      />

      <Card>
        <Tabs items={TABS} value={tab} onChange={changeTab} />

        {tab === 'profile' ? (
          <>
            <CardHeader
              title="Perfil"
              description="Tu identidad dentro del espacio de trabajo."
            />
            {profileQuery.isLoading ? (
              <div className="space-y-4 p-5">
                <Skeleton className="h-20 w-20 rounded-full" />
                <Skeleton className="h-10 w-full max-w-md" />
              </div>
            ) : profileQuery.isError ? (
              <ErrorState
                error={profileQuery.error}
                onRetry={() => void profileQuery.refetch()}
              />
            ) : (
              <CardBody className="space-y-6">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <Avatar
                    name={currentUser?.name ?? 'Usuario'}
                    src={currentUser?.avatarUrl}
                    size="xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-ink">
                      {currentUser?.name}
                    </p>
                    <p className="text-sm text-muted">{currentUser?.email}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge tone={currentUser?.role === 'ADMIN' ? 'brand' : 'neutral'}>
                        {currentUser ? ROLE_LABELS[currentUser.role] : '—'}
                      </Badge>
                      <UserStatusBadge
                        status={(currentUser?.status ?? 'INACTIVE') as UserStatus}
                      />
                      {currentUser?.googleLinked ? (
                        <Badge tone="success">Google vinculado</Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={onSelectFile}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      loading={uploadAvatar.isPending}
                      leftIcon={<Camera className="h-4 w-4" />}
                    >
                      Cambiar foto
                    </Button>
                    {currentUser?.avatarUrl ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void onDeleteAvatar()}
                        loading={removeAvatar.isPending}
                        leftIcon={<Trash2 className="h-4 w-4" />}
                      >
                        Quitar
                      </Button>
                    ) : null}
                  </div>
                </div>

                <form
                  onSubmit={profileForm.handleSubmit((values) =>
                    updateProfile.mutate(values),
                  )}
                  className="max-w-xl space-y-4"
                  noValidate
                >
                  <Field
                    label="Nombre completo"
                    htmlFor="profile-name"
                    error={profileForm.formState.errors.name?.message}
                    required
                  >
                    <Input
                      id="profile-name"
                      autoComplete="name"
                      invalid={Boolean(profileForm.formState.errors.name)}
                      {...profileForm.register('name')}
                    />
                  </Field>
                  <Field
                    label="Teléfono (Telegram)"
                    htmlFor="profile-phone"
                    error={profileForm.formState.errors.phone?.message}
                    hint="Vincúlalo desde la pestaña Telegram para recibir notificaciones."
                  >
                    <Input
                      id="profile-phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="+52 55 1234 5678"
                      invalid={Boolean(profileForm.formState.errors.phone)}
                      {...profileForm.register('phone')}
                    />
                  </Field>
                  <Field
                    label="Correo electrónico"
                    htmlFor="profile-email"
                    hint="Solo un administrador puede cambiar tu correo."
                  >
                    <Input
                      id="profile-email"
                      type="email"
                      value={currentUser?.email ?? ''}
                      disabled
                      readOnly
                    />
                  </Field>
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      loading={
                        updateProfile.isPending || profileForm.formState.isSubmitting
                      }
                      leftIcon={<Save className="h-4 w-4" />}
                    >
                      Guardar perfil
                    </Button>
                  </div>
                </form>

                <div className="grid gap-3 rounded-xl border border-line bg-elevated/40 p-4 text-xs text-muted sm:grid-cols-3">
                  <span>
                    <span className="block text-[10px] font-semibold uppercase tracking-wide">
                      Miembro desde
                    </span>
                    {formatDate(currentUser?.createdAt)}
                  </span>
                  <span>
                    <span className="block text-[10px] font-semibold uppercase tracking-wide">
                      Último acceso
                    </span>
                    {currentUser?.lastLoginAt
                      ? formatDateTime(currentUser.lastLoginAt)
                      : 'Nunca'}
                  </span>
                  <span>
                    <span className="block text-[10px] font-semibold uppercase tracking-wide">
                      Sesión actual
                    </span>
                    {profile
                      ? `${profile.session.rememberMe ? 'Recordada' : 'Estándar'} · vence ${formatDateTime(profile.session.expiresAt)}`
                      : '—'}
                  </span>
                </div>
              </CardBody>
            )}
          </>
        ) : null}

        {tab === 'security' ? (
          <>
            <CardHeader
              title="Seguridad"
              description="Cambia tu contraseña y revisa el estado de la cuenta."
            />
            <CardBody className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={passwordForm.handleSubmit((values) =>
                  changePassword.mutate(values),
                )}
                className="space-y-4"
                noValidate
              >
                {currentUser?.mustChangePassword ? (
                  <Alert variant="warning" title="Cambio de contraseña pendiente">
                    Estás usando una contraseña temporal. Actualízala para proteger tu
                    cuenta.
                  </Alert>
                ) : null}
                {passwordError ? (
                  <Alert variant="error" onClose={() => setPasswordError(null)}>
                    {passwordError}
                  </Alert>
                ) : null}

                <Field
                  label="Contraseña actual"
                  htmlFor="current-password"
                  error={passwordForm.formState.errors.currentPassword?.message}
                  required
                >
                  <Input
                    id="current-password"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    invalid={Boolean(passwordForm.formState.errors.currentPassword)}
                    trailing={
                      <button
                        type="button"
                        onClick={() => setShowCurrent((value) => !value)}
                        className="rounded-md p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
                        aria-label={showCurrent ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      >
                        {showCurrent ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    }
                    {...passwordForm.register('currentPassword')}
                  />
                </Field>
                <Field
                  label="Nueva contraseña"
                  htmlFor="new-password"
                  error={passwordForm.formState.errors.newPassword?.message}
                  hint="Mínimo 10 caracteres, con mayúscula, minúscula y número."
                  required
                >
                  <Input
                    id="new-password"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    invalid={Boolean(passwordForm.formState.errors.newPassword)}
                    trailing={
                      <button
                        type="button"
                        onClick={() => setShowNew((value) => !value)}
                        className="rounded-md p-1.5 text-muted transition hover:bg-elevated hover:text-ink"
                        aria-label={showNew ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      >
                        {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    }
                    {...passwordForm.register('newPassword')}
                  />
                </Field>
                <Field
                  label="Confirmar nueva contraseña"
                  htmlFor="confirm-password"
                  error={passwordForm.formState.errors.confirmPassword?.message}
                  required
                >
                  <Input
                    id="confirm-password"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    invalid={Boolean(passwordForm.formState.errors.confirmPassword)}
                    {...passwordForm.register('confirmPassword')}
                  />
                </Field>
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    loading={
                      changePassword.isPending || passwordForm.formState.isSubmitting
                    }
                    leftIcon={<KeyRound className="h-4 w-4" />}
                  >
                    Actualizar contraseña
                  </Button>
                </div>
              </form>

              <div className="space-y-3">
                <div className="rounded-xl border border-line bg-elevated/40 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <ShieldCheck className="h-4 w-4 text-brand" /> Protección de la cuenta
                  </p>
                  <ul className="mt-3 space-y-2 text-xs leading-5 text-muted">
                    <li>· Las contraseñas se almacenan con Argon2id, nunca en texto plano.</li>
                    <li>· La sesión usa una cookie HttpOnly y un token CSRF por sesión.</li>
                    <li>· Al cambiar la contraseña se cierran las demás sesiones.</li>
                    <li>· La cuenta se bloquea temporalmente tras intentos fallidos repetidos.</li>
                  </ul>
                </div>
                <div className="rounded-xl border border-line p-4">
                  <p className="text-sm font-semibold text-ink">Sesión actual</p>
                  <p className="mt-1 text-xs text-muted">
                    {profile
                      ? `${profile.session.rememberMe ? 'Recordada por 30 días' : 'Duración estándar de 8 horas'} · vence ${formatDateTime(profile.session.expiresAt)}`
                      : 'Cargando…'}
                  </p>
                </div>
                <div className="rounded-xl border border-line p-4">
                  <p className="text-sm font-semibold text-ink">Acceso con Google</p>
                  <p className="mt-1 text-xs text-muted">
                    {currentUser?.googleLinked
                      ? 'Vinculado. Puedes gestionarlo en la pestaña Google.'
                      : 'No vinculado. Puedes vincularlo desde la pestaña Google.'}
                  </p>
                </div>
              </div>
            </CardBody>
          </>
        ) : null}

        {tab === 'preferences' ? (
          <>
            <CardHeader
              title="Preferencias"
              description={`Personaliza la apariencia de ${brand.product}.`}
            />
            <CardBody className="space-y-6">
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Palette className="h-4 w-4 text-brand" /> Tema de la interfaz
                </p>
                <p className="mt-1 text-xs text-muted">
                  La preferencia se guarda en tu cuenta y se aplica en todos tus
                  dispositivos.
                </p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {themeOptions.map((option) => {
                    const active = preference === option.value;
                    const Icon = option.icon;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => selectTheme(option.value)}
                        disabled={updatePreferences.isPending}
                        aria-pressed={active}
                        className={cn(
                          'focus-ring relative flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition',
                          active
                            ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/30'
                            : 'border-line bg-surface hover:border-muted/40 hover:bg-elevated/40',
                        )}
                      >
                        <span className="flex w-full items-center justify-between">
                          <Icon
                            className={cn(
                              'h-5 w-5',
                              active ? 'text-brand-strong dark:text-brand' : 'text-muted',
                            )}
                          />
                          {active ? (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-ink">
                              <Check className="h-3 w-3" />
                            </span>
                          ) : null}
                        </span>
                        <span className="text-sm font-semibold text-ink">
                          {option.label}
                        </span>
                        <span className="text-[11px] leading-5 text-muted">
                          {option.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {updatePreferences.isPending ? (
                  <p className="mt-2 text-[11px] text-muted">Guardando preferencia…</p>
                ) : null}
              </div>

              <div className="grid gap-3 rounded-xl border border-line bg-elevated/40 p-4 text-xs text-muted sm:grid-cols-2">
                <span className="inline-flex items-center gap-2">
                  <Monitor className="h-4 w-4" /> Resolución adaptada a escritorio y móvil.
                </span>
                <span className="inline-flex items-center gap-2">
                  <Palette className="h-4 w-4" /> Paleta corporativa con contraste AA.
                </span>
              </div>
            </CardBody>
          </>
        ) : null}

        {tab === 'sessions' ? (
          <>
            <CardHeader
              title="Sesiones activas"
              description="Dispositivos con acceso a tu cuenta. Cierra las que no reconozcas."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void onRevokeSessions()}
                  loading={revokeSessions.isPending}
                  disabled={sessions.every((session) => session.current)}
                >
                  Cerrar las demás
                </Button>
              }
            />
            {sessionsQuery.isLoading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : sessionsQuery.isError ? (
              <ErrorState
                error={sessionsQuery.error}
                onRetry={() => void sessionsQuery.refetch()}
              />
            ) : sessions.length === 0 ? (
              <div className="p-5 text-sm text-muted">No hay sesiones activas.</div>
            ) : (
              <div className="divide-y divide-line">
                {sessions.map((session) => {
                  const agent = describeAgent(session.userAgent);
                  return (
                    <div
                      key={session.id}
                      className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated text-muted">
                        {agent.mobile ? (
                          <Smartphone className="h-5 w-5" />
                        ) : (
                          <Monitor className="h-5 w-5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                          {agent.label}
                          {session.current ? (
                            <Badge tone="success" dot>
                              Esta sesión
                            </Badge>
                          ) : null}
                          {session.rememberMe ? (
                            <Badge tone="neutral">Recordada</Badge>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          Inició {formatDateTime(session.createdAt)} · última actividad{' '}
                          {formatDateTime(session.lastSeenAt)}
                          {session.ipAddress ? ` · IP ${session.ipAddress}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right text-[11px] text-muted">
                        Vence {formatDateTime(session.expiresAt)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <CardBody className="border-t border-line py-3">
              <p className="flex items-start gap-1.5 text-[11px] text-muted">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Cerrar una sesión invalida su cookie en el servidor de inmediato. Las
                sesiones recordadas duran hasta 30 días; las normales, 8 horas.
              </p>
            </CardBody>
          </>
        ) : null}

        {tab === 'google' ? (
          <>
            <CardHeader
              title="Cuenta de Google"
              description="Vincula tu identidad de Google para iniciar sesión sin contraseña."
            />
            <CardBody className="space-y-5">
              {!profile?.googleEnabled ? (
                <Alert variant="info" title="Google no está configurado">
                  Un administrador debe configurar las credenciales OAuth de Google en el
                  servidor para habilitar esta opción. El acceso con correo y contraseña
                  sigue disponible.
                </Alert>
              ) : null}

              <div className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated text-muted">
                    <Link2 className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {currentUser?.googleLinked
                        ? 'Google vinculado'
                        : 'Google no vinculado'}
                    </p>
                    <p className="mt-1 max-w-lg text-xs leading-5 text-muted">
                      {currentUser?.googleLinked
                        ? 'Puedes iniciar sesión con el botón de Google. Tu correo debe coincidir con el registrado en el CRM.'
                        : 'Solo puedes vincular una cuenta de Google cuyo correo coincida exactamente con tu correo del CRM. No hay auto-registro.'}
                    </p>
                    {currentUser && !currentUser.hasPassword ? (
                      <p className="mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Establece una contraseña antes de desvincular Google para no perder
                        el acceso.
                      </p>
                    ) : null}
                  </div>
                </div>
                {currentUser?.googleLinked ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => void onUnlinkGoogle()}
                    loading={unlinkGoogle.isPending}
                    leftIcon={<Unlink className="h-4 w-4" />}
                    disabled={!currentUser.hasPassword}
                  >
                    Desvincular
                  </Button>
                ) : null}
              </div>

              {profile?.googleEnabled && profile.googleClientId && !currentUser?.googleLinked ? (
                <div className="max-w-sm">
                  <p className="mb-2 text-xs font-medium text-ink">
                    Continuar con tu cuenta de Google
                  </p>
                  <GoogleSignInButton
                    clientId={profile.googleClientId}
                    mode="link"
                    disabled={linkGoogle.isPending}
                    onCredential={(credential) => {
                      if (linkGoogle.isPending) return;
                      linkGoogle.mutate(credential);
                    }}
                  />
                </div>
              ) : null}

              <div className="rounded-xl border border-line bg-elevated/40 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <UserRound className="h-4 w-4 text-brand" /> Cómo funciona
                </p>
                <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
                  <li>· No se crean cuentas automáticamente desde Google.</li>
                  <li>· Tu administrador debe crear primero tu usuario en el CRM.</li>
                  <li>· La vinculación exige que el correo de Google esté verificado y coincida.</li>
                  <li>· Puedes desvincular Google si tienes una contraseña activa.</li>
                </ul>
              </div>
              <p className="text-[11px] text-muted">
                Estado del proveedor:{' '}
                <span className="font-medium text-ink">
                  {profile?.googleEnabled ? 'Configurado en el servidor' : 'No configurado'}
                </span>
                . La integración no se ha validado en vivo sin credenciales reales.
              </p>
            </CardBody>
          </>
        ) : null}

        {tab === 'telegram' ? (
          <>
            <CardHeader
              title="Notificaciones por Telegram"
              description="Recibe en tu teléfono las notificaciones de tareas y recordatorios del CRM."
            />
            <CardBody className="space-y-5">
              {telegramQuery.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-10 w-48" />
                </div>
              ) : telegramQuery.isError ? (
                <ErrorState
                  error={telegramQuery.error}
                  onRetry={() => void telegramQuery.refetch()}
                />
              ) : (
                <>
                  {!telegram?.enabled ? (
                    <Alert variant="info" title="Telegram no está configurado">
                      Un administrador debe configurar el token del bot de Telegram en el
                      servidor para habilitar esta opción.
                    </Alert>
                  ) : null}

                  <div className="flex flex-col gap-4 rounded-xl border border-line p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated text-muted">
                        <Send className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                          {telegram?.linked ? 'Telegram vinculado' : 'Telegram no vinculado'}
                          {telegram?.linked ? <Badge tone="success">Activo</Badge> : null}
                        </p>
                        <p className="mt-1 max-w-lg text-xs leading-5 text-muted">
                          {telegram?.phone
                            ? `Número registrado: ${telegram.phone}`
                            : 'Aún no registras un teléfono. Agrégalo en la pestaña Perfil.'}
                        </p>
                        {telegram?.linked && telegram?.linkedAt ? (
                          <p className="mt-1 text-[11px] text-muted">
                            Vinculado el {formatDateTime(telegram.linkedAt)}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {telegram?.enabled && telegram?.botUsername && !telegram?.linked ? (
                        <Button
                          size="sm"
                          onClick={() =>
                            window.open(
                              `https://t.me/${telegram.botUsername}`,
                              '_blank',
                              'noopener,noreferrer',
                            )
                          }
                          leftIcon={<Send className="h-4 w-4" />}
                        >
                          Abrir bot
                        </Button>
                      ) : null}
                      {telegram?.linked ? (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => testTelegram.mutate()}
                            loading={testTelegram.isPending}
                            leftIcon={<Check className="h-4 w-4" />}
                          >
                            Enviar prueba
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => unlinkTelegram.mutate()}
                            loading={unlinkTelegram.isPending}
                            leftIcon={<Unlink className="h-4 w-4" />}
                          >
                            Desvincular
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-elevated/40 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <Smartphone className="h-4 w-4 text-brand" /> Cómo vincular tu teléfono
                    </p>
                    <ol className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
                      <li>1. Guarda tu número en la pestaña Perfil.</li>
                      <li>
                        2. Abre el bot{telegram?.botUsername ? ` @${telegram.botUsername}` : ''}{' '}
                        en Telegram y pulsa Iniciar.
                      </li>
                      <li>3. Comparte tu número con el botón “Compartir mi número”.</li>
                      <li>
                        4. El CRM valida el número y desde ese momento recibirás aquí tus
                        notificaciones.
                      </li>
                    </ol>
                  </div>

                  <p className="text-[11px] text-muted">
                    Estado del proveedor:{' '}
                    <span className="font-medium text-ink">
                      {telegram?.enabled ? 'Configurado en el servidor' : 'No configurado'}
                    </span>
                    .
                  </p>
                </>
              )}
            </CardBody>
          </>
        ) : null}
      </Card>

      <div className="flex items-center gap-2 px-1 text-[11px] text-muted">
        <Laptop className="h-3.5 w-3.5" />
        Los cambios de tema se aplican al instante y se sincronizan con tu cuenta.
        <button
          type="button"
          onClick={() =>
            info(
              'Soporte',
              'Contacta a un administrador si necesitas cambiar tu correo, rol o acceso.',
            )
          }
          className="font-medium text-brand-strong hover:underline dark:text-brand"
        >
          ¿Necesitas ayuda?
        </button>
      </div>
    </div>
  );
};
