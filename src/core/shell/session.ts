export type ShellSession = {
  user: { id: string; displayName: string; login: string };
  tenant: { legalName: string; rfc: string; tradeName: string | null };
  branchId: string | null;
  branches: Array<{ id: string; code: string; name: string }>;
  modules: Array<{ moduleKey: string; status: string }>;
  permissions: string[];
  csrfToken: string;
  mustChangePassword: boolean;
  error?: { code?: string; message?: string; request_id?: string };
};
