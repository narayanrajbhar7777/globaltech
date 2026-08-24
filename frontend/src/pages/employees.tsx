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
import { useApiQuery } from '@/hooks/use-api-query';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { ApiError, api } from '@/lib/api';
import { formatDate, formatMoney, initialsOf, toDateInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Employee, EmployeeStatus } from '@/types';

interface FormState {
  code: string;
  name: string;
  role: string;
  contactNo: string;
  joiningDate: string;
  hourlyRate: string;
  status: EmployeeStatus;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
}

const EMPTY_FORM: FormState = {
  code: '',
  name: '',
  role: 'Worker',
  contactNo: '',
  joiningDate: toDateInput(),
  hourlyRate: '0',
  status: 'ACTIVE',
  accountNumber: '',
  ifscCode: '',
  bankName: '',
};

function toForm(employee: Employee): FormState {
  return {
    code: employee.code,
    name: employee.name,
    role: employee.role ?? '',
    contactNo: employee.contactNo,
    joiningDate: toDateInput(employee.joiningDate),
    hourlyRate: String(employee.hourlyRate),
    status: employee.status,
    accountNumber: employee.accountNumber ?? '',
    ifscCode: employee.ifscCode ?? '',
    bankName: employee.bankName ?? '',
  };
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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(employee ? toForm(employee) : EMPTY_FORM);
  }, [open, employee]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        code: form.code.trim() || undefined, // let the API auto-number new employees
        hourlyRate: Number(form.hourlyRate) || 0,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{employee ? 'Edit employee' : 'Add employee'}</DialogTitle>
          <DialogDescription>
            Basic details are required; bank details are optional and used for payouts.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="code">Employee code</Label>
              <Input
                id="code"
                value={form.code}
                onChange={(event) => update('code', event.target.value)}
                placeholder={employee ? '' : 'Auto (EMP0001)'}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="name">Full name *</Label>
              <Input
                id="name"
                required
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder="Ramesh Patel"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role">Role</Label>
              <Input
                id="role"
                value={form.role}
                onChange={(event) => update('role', event.target.value)}
                placeholder="Worker"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contactNo">Contact number *</Label>
              <Input
                id="contactNo"
                required
                value={form.contactNo}
                onChange={(event) => update('contactNo', event.target.value)}
                placeholder="9876543210"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="joiningDate">Joining date *</Label>
              <Input
                id="joiningDate"
                type="date"
                required
                value={form.joiningDate}
                onChange={(event) => update('joiningDate', event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="hourlyRate">Hourly rate *</Label>
              <Input
                id="hourlyRate"
                type="number"
                min="0"
                step="0.01"
                required
                value={form.hourlyRate}
                onChange={(event) => update('hourlyRate', event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={form.status}
                onValueChange={(value) => update('status', value as EmployeeStatus)}
              >
                <SelectTrigger id="status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
            <p className="text-sm font-medium">Bank details</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="bankName">Bank name</Label>
                <Input
                  id="bankName"
                  value={form.bankName}
                  onChange={(event) => update('bankName', event.target.value)}
                  placeholder="HDFC Bank"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accountNumber">Account number</Label>
                <Input
                  id="accountNumber"
                  value={form.accountNumber}
                  onChange={(event) => update('accountNumber', event.target.value)}
                  placeholder="50100123456789"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ifscCode">IFSC code</Label>
                <Input
                  id="ifscCode"
                  value={form.ifscCode}
                  onChange={(event) => update('ifscCode', event.target.value.toUpperCase())}
                  placeholder="HDFC0001234"
                />
              </div>
            </div>
          </div>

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
        employee.code.toLowerCase().includes(needle) ||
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
        title="Employees"
        description="Staff records, hourly rates and bank details."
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
              placeholder="Search by name, code, role or contact…"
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
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="INACTIVE">Inactive</SelectItem>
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
        ) : (
          <Table containerClassName="min-h-0 flex-1">
            <TableHeader className="sticky top-0 z-20 bg-card">
              <TableRow>
                <TableHead className="w-[7.5rem]">Code</TableHead>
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
                  <TableCell className="font-mono text-xs text-muted-foreground">{employee.code}</TableCell>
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
                    <Badge variant={employee.status === 'ACTIVE' ? 'success' : 'secondary'}>
                      {employee.status === 'ACTIVE' ? 'Active' : 'Inactive'}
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
