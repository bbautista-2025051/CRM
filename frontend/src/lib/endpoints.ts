import { api, buildQuery, download, type RequestOptions } from './api';
import type {
  ActivityLog,
  Client,
  ClientDetail,
  ClientOption,
  Company,
  CompanyComment,
  CompanyDetail,
  CompanyFile,
  CompanyOption,
  DashboardData,
  GoogleStatus,
  ListResponse,
  Notification,
  NotificationCenter,
  Opportunity,
  OpportunityComment,
  OpportunityFile,
  OpportunityStageOption,
  ProfileResponse,
  ProjectComment,
  ProjectDetail,
  ProjectFile,
  ProjectListResponse,
  ProjectTask,
  PublicUser,
  Sale,
  SaleComment,
  SaleFile,
  TelegramStatus,
  SalesSummary,
  SessionPayload,
  TeamOverview,
  ThemePreference,
  Ticket,
  TicketAssignee,
  TicketDetail,
  UserSession,
} from '@/types';

interface DataEnvelope<T> {
  data: T;
  message?: string;
}

const unwrap = <T>(response: DataEnvelope<T>): T => response.data;

export const authApi = {
  me: (options?: RequestOptions) =>
    api.get<DataEnvelope<SessionPayload>>('/api/auth/me', {
      skipAuthEvent: true,
      ...options,
    }),
  login: (payload: { email: string; password: string; rememberMe: boolean }) =>
    api.post<DataEnvelope<SessionPayload>>('/api/auth/login', payload),
  loginWithGoogle: (credential: string) =>
    api.post<DataEnvelope<SessionPayload>>('/api/auth/google', { credential }),
  googleStatus: () => api.get<DataEnvelope<GoogleStatus>>('/api/auth/google/status'),
  logout: () => api.post<void>('/api/auth/logout'),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    api.post<DataEnvelope<{ user: PublicUser }>>('/api/auth/password', payload),
};

export const dashboardApi = {
  summary: (params: {
    role?: string;
    userId?: string;
    month?: string;
    year?: string | number;
  } = {}) => api.get<DataEnvelope<DashboardData>>(`/api/dashboard/summary${buildQuery(params)}`),
};

export const companiesApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    sector?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ListResponse<Company>>(`/api/companies${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<CompanyDetail>>(`/api/companies/${id}`),
  options: (search?: string, limit = 50) =>
    api.get<DataEnvelope<CompanyOption[]>>(
      `/api/companies/options${buildQuery({ search, limit })}`,
    ),
  sectors: () => api.get<DataEnvelope<string[]>>('/api/companies/sectors'),
  create: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<Company>>('/api/companies', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<Company>>(`/api/companies/${id}`, payload),
  archive: (id: string) =>
    api.delete<DataEnvelope<Company> & { message: string }>(`/api/companies/${id}`),
  uploadAvatar: (id: string, file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return api.post<DataEnvelope<Company> & { message: string }>(
      `/api/companies/${id}/avatar`,
      form,
    );
  },
  removeAvatar: (id: string) =>
    api.delete<DataEnvelope<Company> & { message: string }>(
      `/api/companies/${id}/avatar`,
    ),
  listFiles: (companyId: string) =>
    api.get<DataEnvelope<CompanyFile[]>>(`/api/companies/${companyId}/files`),
  listComments: (companyId: string) =>
    api.get<DataEnvelope<CompanyComment[]>>(`/api/companies/${companyId}/comments`),
  createComment: (companyId: string, body: string, fileIds: string[] = []) =>
    api.post<DataEnvelope<CompanyComment>>(`/api/companies/${companyId}/comments`, {
      body,
      fileIds,
    }),
  uploadFile: (companyId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<DataEnvelope<CompanyFile>>(`/api/companies/${companyId}/files`, form);
  },
  removeFile: (companyId: string, fileId: string) =>
    api.delete<void>(`/api/companies/${companyId}/files/${fileId}`),
  downloadFileUrl: (companyId: string, fileId: string) =>
    `/api/companies/${companyId}/files/${fileId}/download`,
  previewFileUrl: (companyId: string, fileId: string) =>
    `/api/companies/${companyId}/files/${fileId}/preview`,
};

export const clientsApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    companyId?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ListResponse<Client>>(`/api/clients${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<ClientDetail>>(`/api/clients/${id}`),
  options: (params: { search?: string; companyId?: string; limit?: number } = {}) =>
    api.get<DataEnvelope<ClientOption[]>>(
      `/api/clients/options${buildQuery({ limit: 50, ...params })}`,
    ),
  create: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<Client>>('/api/clients', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<Client>>(`/api/clients/${id}`, payload),
  archive: (id: string) =>
    api.delete<DataEnvelope<Client> & { message: string }>(`/api/clients/${id}`),
};

export const opportunitiesApi = {
  stages: () =>
    api.get<DataEnvelope<OpportunityStageOption[]>>('/api/opportunities/stages'),
  createStage: (name: string) =>
    api.post<DataEnvelope<OpportunityStageOption>>('/api/opportunities/stages', { name }),
  deleteStage: (id: string) =>
    api.delete<DataEnvelope<{ id: string; name: string }>>(
      `/api/opportunities/stages/${id}`,
    ),
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    stage?: string;
    status?: string;
    ownerId?: string;
    companyId?: string;
    clientId?: string;
    expectedCloseFrom?: string;
    expectedCloseTo?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ListResponse<Opportunity>>(`/api/opportunities${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<Opportunity>>(`/api/opportunities/${id}`),
  listComments: (id: string) =>
    api.get<DataEnvelope<OpportunityComment[]>>(`/api/opportunities/${id}/comments`),
  createComment: (id: string, body: string, fileIds: string[] = []) =>
    api.post<DataEnvelope<OpportunityComment>>(`/api/opportunities/${id}/comments`, {
      body,
      fileIds,
    }),
  uploadFile: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<DataEnvelope<OpportunityFile>>(`/api/opportunities/${id}/files`, form);
  },
  removeFile: (id: string, fileId: string) =>
    api.delete<void>(`/api/opportunities/${id}/files/${fileId}`),
  downloadFile: (id: string, fileId: string) =>
    download(`/api/opportunities/${id}/files/${fileId}/download`),
  previewFile: (id: string, fileId: string) =>
    download(`/api/opportunities/${id}/files/${fileId}/preview`),
  create: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<Opportunity>>('/api/opportunities', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<Opportunity>>(`/api/opportunities/${id}`, payload),
  remove: (id: string) => api.delete<void>(`/api/opportunities/${id}`),
};

export const salesApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    ownerId?: string;
    clientId?: string;
    companyId?: string;
    hasTicket?: boolean;
    ticketStage?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ListResponse<Sale>>(`/api/sales${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<Sale>>(`/api/sales/${id}`),
  summary: (params: { ownerId?: string; dateFrom?: string; dateTo?: string } = {}) =>
    api.get<DataEnvelope<SalesSummary>>(`/api/sales/summary${buildQuery(params)}`),
  listStatuses: () =>
    api.get<DataEnvelope<Array<{ id: string; name: string }>>>('/api/sales/statuses'),
  createStatus: (name: string) =>
    api.post<DataEnvelope<{ id: string; name: string }>>('/api/sales/statuses', {
      name,
    }),
  deleteStatus: (id: string) =>
    api.delete<DataEnvelope<{ id: string; name: string }>>(
      `/api/sales/statuses/${id}`,
    ),
  listComments: (id: string) =>
    api.get<DataEnvelope<SaleComment[]>>(`/api/sales/${id}/comments`),
  createComment: (id: string, body: string, fileIds: string[] = []) =>
    api.post<DataEnvelope<SaleComment>>(`/api/sales/${id}/comments`, { body, fileIds }),
  uploadFile: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<DataEnvelope<SaleFile>>(`/api/sales/${id}/files`, form);
  },
  removeFile: (id: string, fileId: string) =>
    api.delete<void>(`/api/sales/${id}/files/${fileId}`),
  downloadFile: (id: string, fileId: string) =>
    download(`/api/sales/${id}/files/${fileId}/download`),
  previewFile: (id: string, fileId: string) =>
    `/api/sales/${id}/files/${fileId}/preview`,
  create: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<Sale>>('/api/sales', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<Sale>>(`/api/sales/${id}`, payload),
  updateTicket: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<Sale>>(`/api/sales/${id}/ticket`, payload),
  confirm: (id: string) =>
    api.patch<DataEnvelope<Sale>>(`/api/sales/${id}`, { status: 'CONFIRMED' }),
  cancel: (id: string) =>
    api.post<DataEnvelope<Sale> & { message: string }>(`/api/sales/${id}/cancel`),
};

export const ticketsApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    saleId?: string;
    stage?: string;
    companyId?: string;
    clientId?: string;
    ownerId?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ListResponse<Ticket>>(`/api/tickets${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<TicketDetail>>(`/api/tickets/${id}`),
  create: (saleId: string, assigneeId: string) =>
    api.post<DataEnvelope<Ticket>>('/api/tickets', { saleId, assigneeId }),
  assignees: () =>
    api.get<DataEnvelope<TicketAssignee[]>>('/api/tickets/assignees'),
  update: (id: string, payload: { stage: string }) =>
    api.patch<DataEnvelope<Ticket>>(`/api/tickets/${id}`, payload),
  remove: (id: string) => api.delete<void>(`/api/tickets/${id}`),
  listComments: (id: string) =>
    api.get<DataEnvelope<SaleComment[]>>(`/api/tickets/${id}/comments`),
  createComment: (id: string, body: string, fileIds: string[] = []) =>
    api.post<DataEnvelope<SaleComment>>(`/api/tickets/${id}/comments`, {
      body,
      fileIds,
    }),
  uploadFile: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<DataEnvelope<SaleFile>>(`/api/tickets/${id}/files`, form);
  },
  removeFile: (id: string, fileId: string) =>
    api.delete<void>(`/api/tickets/${id}/files/${fileId}`),
  downloadFile: (id: string, fileId: string) =>
    download(`/api/tickets/${id}/files/${fileId}/download`),
};

export const projectsApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    companyId?: string;
    managerId?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ProjectListResponse>(`/api/projects${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<ProjectDetail>>(`/api/projects/${id}`),
  create: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<ProjectDetail>>('/api/projects', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<ProjectDetail>>(`/api/projects/${id}`, payload),
  remove: (id: string) => api.delete<void>(`/api/projects/${id}`),
  createTask: (projectId: string, payload: Record<string, unknown>) =>
    api.post<DataEnvelope<ProjectTask>>(`/api/projects/${projectId}/tasks`, payload),
  updateTask: (projectId: string, taskId: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<ProjectTask>>(`/api/projects/${projectId}/tasks/${taskId}`, payload),
  removeTask: (projectId: string, taskId: string) =>
    api.delete<void>(`/api/projects/${projectId}/tasks/${taskId}`),
  createTicket: (projectId: string, assigneeId: string) =>
    api.post<DataEnvelope<Ticket>>(`/api/projects/${projectId}/tickets`, { assigneeId }),
  listFiles: (projectId: string) =>
    api.get<DataEnvelope<ProjectFile[]>>(`/api/projects/${projectId}/files`),
  listComments: (projectId: string) =>
    api.get<DataEnvelope<ProjectComment[]>>(`/api/projects/${projectId}/comments`),
  createComment: (projectId: string, body: string, fileIds: string[] = []) =>
    api.post<DataEnvelope<ProjectComment>>(`/api/projects/${projectId}/comments`, {
      body,
      fileIds,
    }),
  uploadFile: (projectId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post<DataEnvelope<ProjectFile>>(`/api/projects/${projectId}/files`, form);
  },
  removeFile: (projectId: string, fileId: string) =>
    api.delete<void>(`/api/projects/${projectId}/files/${fileId}`),
  downloadFile: (projectId: string, fileId: string) =>
    download(`/api/projects/${projectId}/files/${fileId}/download`),
  previewFile: (projectId: string, fileId: string) =>
    download(`/api/projects/${projectId}/files/${fileId}/preview`),
};

export const teamApi = {
  overview: (params: { projectId?: string; status?: string; search?: string } = {}) =>
    api.get<DataEnvelope<TeamOverview>>(`/api/team/overview${buildQuery(params)}`),
  members: () =>
    api.get<DataEnvelope<Array<Pick<PublicUser, 'id' | 'name' | 'email' | 'role' | 'status' | 'avatarUrl'>>>>(
      '/api/team/members',
    ),

  createTask: (projectId: string, payload: Record<string, unknown>) =>
    api.post<DataEnvelope<ProjectTask>>(`/api/team/${projectId}/tasks`, payload),

  updateTask: (projectId: string, taskId: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<ProjectTask>>(
      `/api/team/${projectId}/tasks/${taskId}`,
      payload,
    ),

  deleteTask: (projectId: string, taskId: string) =>
    api.delete<void>(`/api/team/${projectId}/tasks/${taskId}`),

  getTask: (taskId: string) =>
    api.get<DataEnvelope<ProjectTask>>(`/api/team/tasks/${taskId}`),

  listTaskComments: (taskId: string) =>
    api.get<DataEnvelope<ProjectComment[]>>(`/api/team/tasks/${taskId}/comments`),
  createTaskComment: (taskId: string, body: string) =>
    api.post<DataEnvelope<ProjectComment>>(`/api/team/tasks/${taskId}/comments`, { body }),
};

export const tasksApi = {
  get: (taskId: string) =>
    api.get<DataEnvelope<ProjectTask>>(`/api/team/tasks/${taskId}`),
};

export const usersApi = {
  list: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    role?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
  }) => api.get<ListResponse<PublicUser>>(`/api/users${buildQuery(params)}`),
  get: (id: string) => api.get<DataEnvelope<PublicUser>>(`/api/users/${id}`),
  create: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<PublicUser>>('/api/users', payload),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<PublicUser>>(`/api/users/${id}`, payload),
  resetPassword: (id: string, newPassword: string) =>
    api.post<void>(`/api/users/${id}/reset-password`, { newPassword }),
};

export const telegramApi = {
  status: () => api.get<DataEnvelope<TelegramStatus>>('/api/telegram/status'),
  unlink: () => api.post<{ message: string }>('/api/telegram/unlink'),
  test: () => api.post<{ message: string }>('/api/telegram/test'),
};

export const settingsApi = {
  profile: () => api.get<DataEnvelope<ProfileResponse>>('/api/settings/profile'),
  updateProfile: (values: { name: string; phone?: string }) =>
    api.patch<DataEnvelope<{ user: PublicUser }> & { message: string }>(
      '/api/settings/profile',
      values,
    ),
  updatePreferences: (themePreference: ThemePreference) =>
    api.patch<DataEnvelope<{ user: PublicUser }>>('/api/settings/preferences', {
      themePreference,
    }),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return api.post<DataEnvelope<{ user: PublicUser }> & { message: string }>(
      '/api/settings/avatar',
      form,
    );
  },
  deleteAvatar: () =>
    api.delete<DataEnvelope<{ user: PublicUser }> & { message: string }>(
      '/api/settings/avatar',
    ),
  linkGoogle: (credential: string) =>
    api.post<DataEnvelope<{ user: PublicUser }> & { message: string }>(
      '/api/settings/google/link',
      { credential },
    ),
  unlinkGoogle: () =>
    api.post<DataEnvelope<{ user: PublicUser }> & { message: string }>(
      '/api/settings/google/unlink',
    ),
  sessions: () => api.get<DataEnvelope<UserSession[]>>('/api/settings/sessions'),
  revokeOtherSessions: () =>
    api.post<DataEnvelope<{ revoked: number }> & { message: string }>(
      '/api/settings/sessions/revoke-others',
    ),
};

export const activityApi = {
  list: (params: { entityType?: string; entityId?: string; limit?: number } = {}) =>
    api.get<DataEnvelope<ActivityLog[]>>(`/api/activity${buildQuery({ limit: 50, ...params })}`),
};

export const notificationsApi = {
  list: () => api.get<DataEnvelope<NotificationCenter>>('/api/notifications'),
  checkTaskReminders: () =>
    api.post<DataEnvelope<{ created: unknown[]; count: number }>>(
      '/api/notifications/check-task-reminders',
    ),
  markRead: (id: string) =>
    api.patch<DataEnvelope<Notification>>(`/api/notifications/${id}/read`),
  markAllRead: () =>
    api.patch<DataEnvelope<{ updated: number }>>('/api/notifications/read-all'),
};

export const financeApi = {
  dashboard: (params: Record<string, string | number | undefined> = {}) =>
    api.get<DataEnvelope<any>>(`/api/finance/dashboard${buildQuery(params)}`),
  profitability: (params: Record<string, string | number | undefined> = {}) =>
    api.get<DataEnvelope<any>>(`/api/finance/profitability${buildQuery(params)}`),
  party: (params: Record<string, string | number | undefined> = {}) =>
    api.get<DataEnvelope<any>>(`/api/finance/party${buildQuery(params)}`),
  accounts: () => api.get<DataEnvelope<any[]>>('/api/finance/accounts'),
  reports: (params: Record<string, string | number | undefined> = {}) =>
    api.get<DataEnvelope<any>>(`/api/finance/reports${buildQuery(params)}`),
  invoices: (params: Record<string, string | number | undefined> = {}) =>
    api.get<{ data: any[]; meta: any }>(`/api/finance/invoices${buildQuery(params)}`),
  invoice: (id: string) => api.get<DataEnvelope<any>>(`/api/finance/invoices/${id}`),
  createInvoice: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>('/api/finance/invoices', payload),
  updateInvoice: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<any> & { message: string }>(`/api/finance/invoices/${id}`, payload),
  voidInvoice: (id: string) =>
    api.delete<DataEnvelope<any> & { message: string }>(`/api/finance/invoices/${id}`),
  addInvoicePayment: (id: string, payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>(
      `/api/finance/invoices/${id}/payments`,
      payload,
    ),
  receivables: (params: Record<string, string | number | undefined> = {}) =>
    api.get<{ data: any[]; meta: any; summary: any }>(
      `/api/finance/receivables${buildQuery(params)}`,
    ),
  payables: (params: Record<string, string | number | undefined> = {}) =>
    api.get<{ data: any[]; meta: any; summary: any }>(
      `/api/finance/payables${buildQuery(params)}`,
    ),
  createPayable: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>('/api/finance/payables', payload),
  updatePayable: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<any> & { message: string }>(`/api/finance/payables/${id}`, payload),
  voidPayable: (id: string) =>
    api.delete<DataEnvelope<any> & { message: string }>(`/api/finance/payables/${id}`),
  addPayablePayment: (id: string, payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>(
      `/api/finance/payables/${id}/payments`,
      payload,
    ),
  projects: (params: Record<string, string | number | undefined> = {}) =>
    api.get<DataEnvelope<any>>(`/api/finance/projects${buildQuery(params)}`),
  project: (id: string, params: Record<string, string | number | undefined> = {}) =>
    api.get<DataEnvelope<any>>(`/api/finance/projects/${id}${buildQuery(params)}`),
  addProjectCost: (id: string, payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>(`/api/finance/projects/${id}/costs`, payload),
  updateProjectCost: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<any> & { message: string }>(`/api/finance/project-costs/${id}`, payload),
  deleteProjectCost: (id: string) =>
    api.delete<DataEnvelope<any> & { message: string }>(`/api/finance/project-costs/${id}`),
  expenses: (params: Record<string, string | number | undefined> = {}) =>
    api.get<{ data: any[]; meta: any; summary: any }>(
      `/api/finance/expenses${buildQuery(params)}`,
    ),
  createExpense: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>('/api/finance/expenses', payload),
  updateExpense: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<any> & { message: string }>(`/api/finance/expenses/${id}`, payload),
  deleteExpense: (id: string) =>
    api.delete<DataEnvelope<any> & { message: string }>(`/api/finance/expenses/${id}`),
  taxes: (params: Record<string, string | number | undefined> = {}) =>
    api.get<{ data: any[]; meta: any; summary: any }>(
      `/api/finance/taxes${buildQuery(params)}`,
    ),
  createTax: (payload: Record<string, unknown>) =>
    api.post<DataEnvelope<any> & { message: string }>('/api/finance/taxes', payload),
  updateTax: (id: string, payload: Record<string, unknown>) =>
    api.patch<DataEnvelope<any> & { message: string }>(`/api/finance/taxes/${id}`, payload),
  deleteTax: (id: string) =>
    api.delete<DataEnvelope<any> & { message: string }>(`/api/finance/taxes/${id}`),
};

export { unwrap };
