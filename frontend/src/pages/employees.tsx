import { Loader2, Pencil, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RecordCard, RecordCardList } from '@/components/record-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useIsMobile } from '@/hooks/use-media-query';
import { ApiError, api } from '@/lib/api';
import {
  EMPLOYEE_LIMITS,
  ROLE_OPTIONS,
  STATUS_OPTIONS,
  isActive,
  sanitize,
  statusLabel,
  validateEmployee,
  type EmployeeFormErrors,
  type EmployeeFormValues,
} from '@/lib/employee-rules';
import { formatDate, formatMoney, initialsOf, toDateInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Employee, EmployeeStatus } from '@/types';

type FormState = EmployeeFormValues;

const CUSTOM_ROLE = '__custom__';

const EMPTY_FORM: FormState = {
  name: '',
  role: 'Welder',
  contactNo: '',
  joiningDate: toDateInput(),
  dateOfBirth: '',
  hourlyRate: '',
  status: 'Y',
  accountNumber: '',
  ifscCode: '',
  bankName: '',
};

function toForm(employee: Employee): FormState {
  return {
    name: employee.name,
    role: employee.role ?? '',
    contactNo: employee.contactNo,
    joiningDate: toDateInput(employee.joiningDate),
    dateOfBirth: employee.dateOfBirth ? toDateInput(employee.dateOfBirth) : '',
    hourlyRate: String(employee.hourlyRate),
    status: employee.status,
    accountNumber: employee.accountNumber ?? '',
    ifscCode: employee.ifscCode ?? '',
    bankName: employee.bankName ?? '',
  };
}

/** One labelled field, with its error message and character counter. */
function Field({
  id,
  label,
  required,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** A titled block of the form — Employee Detail, Work Info, Bank Detail. */
function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-lg border bg-muted/30 p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function EmployeeDialog({
  open,
  employee,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  employee: Employee | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<EmployeeFormErrors>({});
  const [saving, setSaving] = useState(false);
  /** True once the role is something other than a preset, so the text box shows. */
  const [customRole, setCustomRole] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next = employee ? toForm(employee) : EMPTY_FORM;
    setForm(next);
    setErrors({});
    setCustomRole(Boolean(next.role) && !ROLE_OPTIONS.includes(next.role as never));
  }, [open, employee]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    // Clear a field's error as soon as the user edits it; re-checked on submit.
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const found = validateEmployee(form);
    setErrors(found);
    if (Object.keys(found).length) {
      toast.error('Please correct the highlighted fields');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        role: form.role.trim(),
        contactNo: form.contactNo.trim(),
        joiningDate: form.joiningDate,
        dateOfBirth: form.dateOfBirth,
        hourlyRate: Number(form.hourlyRate),
        status: form.status,
        bankName: form.bankName.trim(),
        accountNumber: form.accountNumber.trim(),
        ifscCode: form.ifscCode.trim(),
      };
      if (employee) await api.put(`/employees/${employee.id}`, payload);
      else await api.post('/employees', payload);

      toast.success(employee ? 'Employee updated' : 'Employee added');
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save employee');
    } finally {
      setSaving(false);
    }
  }

  const today = toDateInput();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{employee ? 'Edit employee' : 'Add employee'}</DialogTitle>
          <DialogDescription>
            {employee
              ? 'Update this employee’s details. Bank details are optional.'
              : 'Add a new employee. Bank details are optional.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="max-h-[70vh] space-y-4 overflow-y-auto scrollbar-thin pr-1">
          <Section title="Employee Detail" description="Who the employee is.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="name"
                label="Full name"
                required
                error={errors.name}
                hint={`${form.name.length}/${EMPLOYEE_LIMITS.name} · letters, numbers, "-" and ":"`}
              >
                <Input
                  id="name"
                  value={form.name}
                  maxLength={EMPLOYEE_LIMITS.name}
                  aria-invalid={Boolean(errors.name)}
                  onChange={(event) => update('name', sanitize.name(event.target.value))}
                  placeholder="Ramesh Patel"
                />
              </Field>

              <Field
                id="contactNo"
                label="Contact number"
                required
                error={errors.contactNo}
                hint={`${form.contactNo.length}/10 digits`}
              >
                <Input
                  id="contactNo"
                  inputMode="numeric"
                  value={form.contactNo}
                  aria-invalid={Boolean(errors.contactNo)}
                  onChange={(event) =>
                    update('contactNo', sanitize.digits(event.target.value, EMPLOYEE_LIMITS.contactNo))
                  }
                  placeholder="9876543210"
                />
              </Field>

              <Field id="dateOfBirth" label="Date of birth" required error={errors.dateOfBirth}>
                <Input
                  id="dateOfBirth"
                  type="date"
                  max={today}
                  value={form.dateOfBirth}
                  aria-invalid={Boolean(errors.dateOfBirth)}
                  onChange={(event) => update('dateOfBirth', event.target.value)}
                />
              </Field>
            </div>
          </Section>

          <Section title="Employee Work Info" description="Role, start date and pay.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="role"
                label="Role"
                required
                error={errors.role}
                hint={customRole ? `${form.role.length}/${EMPLOYEE_LIMITS.role} characters` : undefined}
              >
                <div className="space-y-2">
                  <Select
                    value={customRole ? CUSTOM_ROLE : form.role}
                    onValueChange={(value) => {
                      if (value === CUSTOM_ROLE) {
                        setCustomRole(true);
                        update('role', '');
                      } else {
                        setCustomRole(false);
                        update('role', value);
                      }
                    }}
                  >
                    <SelectTrigger id="role" aria-invalid={Boolean(errors.role)}>
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLE_OPTIONS.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                      <SelectItem value={CUSTOM_ROLE}>Other…</SelectItem>
                    </SelectContent>
                  </Select>
                  {customRole && (
                    <Input
                      aria-label="Custom role"
                      value={form.role}
                      maxLength={EMPLOYEE_LIMITS.role}
                      aria-invalid={Boolean(errors.role)}
                      onChange={(event) => update('role', sanitize.role(event.target.value))}
                      placeholder="Supervisor"
                    />
                  )}
                </div>
              </Field>

              <Field id="joiningDate" label="Joining date" required error={errors.joiningDate}>
                <Input
                  id="joiningDate"
                  type="date"
                  value={form.joiningDate}
                  aria-invalid={Boolean(errors.joiningDate)}
                  onChange={(event) => update('joiningDate', event.target.value)}
                />
              </Field>

              <Field
                id="hourlyRate"
                label="Hourly rate"
                required
                error={errors.hourlyRate}
                hint="Per hour, up to 2 decimals — e.g. 125.37"
              >
                <Input
                  id="hourlyRate"
                  inputMode="decimal"
                  value={form.hourlyRate}
                  aria-invalid={Boolean(errors.hourlyRate)}
                  onChange={(event) => update('hourlyRate', sanitize.rate(event.target.value))}
                  placeholder="125.37"
                />
              </Field>

              <Field id="status" label="Status" required error={errors.status}>
                <Select
                  value={form.status}
                  onValueChange={(value) => update('status', value as EmployeeStatus)}
                >
                  <SelectTrigger id="status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </Section>

          <Section title="Bank Detail" description="Optional — used for payouts.">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field
                id="bankName"
                label="Bank name"
                error={errors.bankName}
                hint={`${form.bankName.length}/${EMPLOYEE_LIMITS.bankName}`}
              >
                <Input
                  id="bankName"
                  value={form.bankName}
                  maxLength={EMPLOYEE_LIMITS.bankName}
                  aria-invalid={Boolean(errors.bankName)}
                  onChange={(event) => update('bankName', sanitize.bankName(event.target.value))}
                  placeholder="HDFC Bank"
                />
              </Field>

              <Field
                id="accountNumber"
                label="Account number"
                error={errors.accountNumber}
                hint={`${form.accountNumber.length}/${EMPLOYEE_LIMITS.accountNumber} digits`}
              >
                <Input
                  id="accountNumber"
                  inputMode="numeric"
                  value={form.accountNumber}
                  aria-invalid={Boolean(errors.accountNumber)}
                  onChange={(event) =>
                    update(
                      'accountNumber',
                      sanitize.digits(event.target.value, EMPLOYEE_LIMITS.accountNumber),
                    )
                  }
                  placeholder="50100123456789"
                />
              </Field>

              <Field
                id="ifscCode"
                label="IFSC code"
                error={errors.ifscCode}
                hint={`${form.ifscCode.length}/${EMPLOYEE_LIMITS.ifscCode}`}
              >
                <Input
                  id="ifscCode"
                  value={form.ifscCode}
                  aria-invalid={Boolean(errors.ifscCode)}
                  onChange={(event) =>
                    update(
                      'ifscCode',
                      sanitize.alphanumeric(event.target.value, EMPLOYEE_LIMITS.ifscCode),
                    )
                  }
                  placeholder="HDFC0001234"
                />
              </Field>
            </div>
          </Section>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {employee ? 'Save changes' : 'Add employee'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function EmployeesPage() {
  const isMobile = useIsMobile();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EmployeeStatus>('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Debounce the server query; useTransition keeps typing responsive while the
  // (potentially large) filtered table re-renders.
  const debouncedSearch = useDebouncedValue(search, 300);
  const [isPending, startTransition] = useTransition();
  const [instantFilter, setInstantFilter] = useState('');

  const { data, loading, error, refetch, fetching } = useApiQuery<Employee[]>(
    (signal) =>
      api.get<Employee[]>(
        '/employees',
        {
          search: debouncedSearch || undefined,
          status: statusFilter === 'ALL' ? undefined : statusFilter,
        },
        signal,
      ),
    [debouncedSearch, statusFilter],
  );

  const employees = useMemo(() => {
    const rows = data ?? [];
    const needle = instantFilter.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (employee) =>
        employee.name.toLowerCase().includes(needle) ||
        (employee.role ?? '').toLowerCase().includes(needle) ||
        employee.contactNo.includes(needle),
    );
  }, [data, instantFilter]);

  function handleSearchChange(value: string) {
    setSearch(value);
    startTransition(() => setInstantFilter(value));
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/employees/${pendingDelete.id}`);
      toast.success(`${pendingDelete.name} removed`);
      setPendingDelete(null);
      refetch();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not delete employee');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-7xl flex-col">
      <PageHeader
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add employee
          </Button>
        }
      />

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-col gap-3 border-b p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Search by name, role or contact…"
              className="pl-9"
            />
            {(fetching || isPending) && (
              <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>

          <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
            <SelectTrigger className="sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All statuses</SelectItem>
              {STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <span className="text-sm text-muted-foreground sm:ml-2">
            {employees.length} {employees.length === 1 ? 'employee' : 'employees'}
          </span>
        </div>

        {loading ? (
          <TableSkeleton columns={6} />
        ) : error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : employees.length === 0 ? (
          <EmptyState
            title="No employees found"
            description={search ? 'Try a different search term.' : 'Add your first employee to get started.'}
            action={
              !search ? (
                <Button
                  onClick={() => {
                    setEditing(null);
                    setDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add employee
                </Button>
              ) : undefined
            }
          />
        ) : isMobile ? (
          <RecordCardList>
            {employees.map((employee) => (
              <RecordCard
                key={employee.id}
                title={employee.name}
                badge={
                  <Badge variant={isActive(employee.status) ? 'success' : 'secondary'}>
                    {statusLabel(employee.status)}
                  </Badge>
                }
                value={formatMoney(employee.hourlyRate)}
                valueLabel="Hourly"
                fields={[
                  { label: 'Role', value: employee.role ?? '—' },
                  { label: 'Contact', value: employee.contactNo },
                  { label: 'Joined', value: formatDate(employee.joiningDate) },
                  { label: 'Bank', value: employee.bankName ?? '—' },
                  ...(employee.accountNumber
                    ? [{ label: 'Account', value: employee.accountNumber, wide: true }]
                    : []),
                ]}
                actions={
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditing(employee);
                        setDialogOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setPendingDelete(employee)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </Button>
                  </>
                }
              />
            ))}
          </RecordCardList>
        ) : (
          <Table containerClassName="min-h-0 flex-1">
            <TableHeader className="sticky top-0 z-20 bg-card">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="text-right">Hourly rate</TableHead>
                <TableHead>Bank</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-[90px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.map((employee) => (
                <TableRow key={employee.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {initialsOf(employee.name) || <UserRound className="h-4 w-4" />}
                      </span>
                      <p className="truncate font-medium">{employee.name}</p>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{employee.role ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">{employee.contactNo}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDate(employee.joiningDate)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium">
                    {formatMoney(employee.hourlyRate)}
                  </TableCell>
                  <TableCell>
                    {employee.bankName ? (
                      <div className="min-w-0">
                        <p className="truncate text-sm">{employee.bankName}</p>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {employee.accountNumber ?? '—'}
                        </p>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={isActive(employee.status) ? 'success' : 'secondary'}>
                      {statusLabel(employee.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${employee.name}`}
                        onClick={() => {
                          setEditing(employee);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${employee.name}`}
                        className="text-destructive hover:text-destructive"
                        onClick={() => setPendingDelete(employee)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <EmployeeDialog
        open={dialogOpen}
        employee={editing}
        onOpenChange={setDialogOpen}
        onSaved={refetch}
      />

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pendingDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. Employees with attendance, advances or salary history are protected —
              mark them inactive instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(buttonVariants({ variant: 'destructive' }))}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
