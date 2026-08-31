import { Loader2, Paperclip } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api, fileUrl } from '@/lib/api';
import { toDateTimeInput } from '@/lib/format';
import type { Advance, AdvanceType, Employee } from '@/types';

interface FormState {
  /** Kept as a string because Radix Select values must be strings. */
  employeeId: string;
  dateTime: string;
  amount: string;
  type: AdvanceType;
  note: string;
}

function emptyForm(employeeId = ''): FormState {
  return {
    employeeId,
    // Defaults to right now, so recording an advance is a one-field job.
    dateTime: toDateTimeInput(),
    amount: '',
    type: 'CASH',
    note: '',
  };
}

interface AdvanceDialogProps {
  open: boolean;
  /** The advance being edited, or null to create a new one. */
  advance: Advance | null;
  employees: Employee[];
  /** Pre-selects and locks the employee (used on an employee's report page). */
  lockedEmployeeId?: number;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

export function AdvanceDialog({
  open,
  advance,
  employees,
  lockedEmployeeId,
  onOpenChange,
  onSaved,
}: AdvanceDialogProps) {
  const [form, setForm] = useState<FormState>(emptyForm());
  const [file, setFile] = useState<File | null>(null);
  const [removeAttachment, setRemoveAttachment] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setRemoveAttachment(false);
    setForm(
      advance
        ? {
            employeeId: String(advance.employeeId),
            dateTime: toDateTimeInput(advance.dateTime),
            amount: String(advance.amount),
            type: advance.type,
            note: advance.note ?? '',
          }
        : emptyForm(lockedEmployeeId ? String(lockedEmployeeId) : ''),
    );
  }, [open, advance, lockedEmployeeId]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.employeeId) {
      toast.error('Select an employee');
      return;
    }
    setSaving(true);
    try {
      // Multipart only when a file is involved, otherwise plain JSON.
      let body: FormData | Record<string, unknown>;
      if (file || removeAttachment) {
        const formData = new FormData();
        formData.append('employeeId', form.employeeId);
        formData.append('dateTime', form.dateTime);
        formData.append('amount', form.amount);
        formData.append('type', form.type);
        formData.append('note', form.note);
        if (file) formData.append('attachment', file);
        if (removeAttachment && !file) formData.append('removeAttachment', 'true');
        body = formData;
      } else {
        body = { ...form, employeeId: Number(form.employeeId), amount: Number(form.amount) };
      }

      if (advance) await api.put(`/advances/${advance.id}`, body);
      else await api.post('/advances', body);

      toast.success(advance ? 'Advance updated' : 'Advance recorded');
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save advance');
    } finally {
      setSaving(false);
    }
  }

  const existingAttachment = advance?.attachmentPath && !removeAttachment ? advance.attachmentPath : null;
  const lockedEmployee = employees.find((employee) => String(employee.id) === form.employeeId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{advance ? 'Edit advance' : 'New advance'}</DialogTitle>
          <DialogDescription>
            Advances dated inside a month are deducted from that month&apos;s salary.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="advance-employee">Employee *</Label>
            {lockedEmployeeId ? (
              <Input
                id="advance-employee"
                readOnly
                value={lockedEmployee ? lockedEmployee.name : 'Selected employee'}
                className="bg-muted"
              />
            ) : (
              <Select value={form.employeeId} onValueChange={(value) => update('employeeId', value)}>
                <SelectTrigger id="advance-employee">
                  <SelectValue placeholder="Select an employee" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((employee) => (
                    <SelectItem key={employee.id} value={String(employee.id)}>
                      {employee.name}
                      {employee.role ? ` · ${employee.role}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="advance-amount">Amount *</Label>
              <Input
                id="advance-amount"
                type="number"
                min="0.01"
                step="0.01"
                required
                autoFocus
                value={form.amount}
                onChange={(event) => update('amount', event.target.value)}
                placeholder="5000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="advance-type">Type</Label>
              <Select value={form.type} onValueChange={(value) => update('type', value as AdvanceType)}>
                <SelectTrigger id="advance-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASH">Cash</SelectItem>
                  <SelectItem value="ONLINE">Online</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="advance-date">Date &amp; time *</Label>
              <Input
                id="advance-date"
                type="datetime-local"
                required
                value={form.dateTime}
                onChange={(event) => update('dateTime', event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="advance-note">Note</Label>
            <Textarea
              id="advance-note"
              value={form.note}
              onChange={(event) => update('note', event.target.value)}
              placeholder="Reason for the advance (optional)"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="advance-file">Attachment (image or PDF, max 5 MB)</Label>
            <Input
              id="advance-file"
              type="file"
              accept="image/*,application/pdf"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            {existingAttachment && (
              <div className="flex items-center gap-2 text-sm">
                <a
                  href={fileUrl(existingAttachment) ?? '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  Current attachment
                </a>
                <Button type="button" variant="ghost" size="sm" onClick={() => setRemoveAttachment(true)}>
                  Remove
                </Button>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {advance ? 'Save changes' : 'Add advance'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
