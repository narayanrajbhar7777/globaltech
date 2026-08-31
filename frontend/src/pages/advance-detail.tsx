import { ArrowLeft, Loader2, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { AdvanceDialog } from '@/components/advance-dialog';
import { PageHeader } from '@/components/page-header';
import { StatCard } from '@/components/stat-card';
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
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RecordCard, RecordCardList } from '@/components/record-card';
import { useApiQuery } from '@/hooks/use-api-query';
import { useIsMobile } from '@/hooks/use-media-query';
import { ApiError, api, fileUrl } from '@/lib/api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Advance, Employee } from '@/types';
import { HandCoins, Wallet } from 'lucide-react';

export default function AdvanceDetailPage() {
  const isMobile = useIsMobile();
  const { employeeId: employeeIdParam = '' } = useParams<{ employeeId: string }>();
  const employeeId = Number(employeeIdParam);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Advance | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Advance | null>(null);
  const [deleting, setDeleting] = useState(false);

  const employeeQuery = useApiQuery<Employee>(
    (signal) => api.get<Employee>(`/employees/${employeeId}`, undefined, signal),
    [employeeId],
    { enabled: Number.isInteger(employeeId) && employeeId > 0 },
  );

  const { data, loading, error, refetch } = useApiQuery<Advance[]>(
    (signal) => api.get<Advance[]>('/advances', { employeeId }, signal),
    [employeeId],
    { enabled: Number.isInteger(employeeId) && employeeId > 0 },
  );

  const advances = data ?? [];
  const total = advances.reduce((sum, advance) => sum + advance.amount, 0);
  const cashTotal = advances
    .filter((advance) => advance.type === 'CASH')
    .reduce((sum, advance) => sum + advance.amount, 0);
  const employee = employeeQuery.data;

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/advances/${pendingDelete.id}`);
      toast.success('Advance deleted');
      setPendingDelete(null);
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete advance');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col">
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 w-fit shrink-0">
        <Link to="/advances">
          <ArrowLeft className="h-4 w-4" />
          All advances
        </Link>
      </Button>

      <PageHeader
        title={employee ? `${employee.name} — advances` : 'Advance report'}
        description={
          employee
            ? `${employee.role ? `${employee.role} · ` : ''}${employee.contactNo}`
            : 'Every advance recorded for this employee.'
        }
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add advance
          </Button>
        }
      />

      <div className="mb-4 grid shrink-0 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total advances"
          value={formatMoney(total)}
          hint={`${advances.length} ${advances.length === 1 ? 'entry' : 'entries'}`}
          icon={Wallet}
          loading={loading}
        />
        <StatCard label="Cash" value={formatMoney(cashTotal)} icon={HandCoins} loading={loading} />
        <StatCard
          label="Online"
          value={formatMoney(total - cashTotal)}
          icon={HandCoins}
          tone="success"
          loading={loading}
        />
      </div>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton columns={5} />
        ) : error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : advances.length === 0 ? (
          <EmptyState
            title="No advances yet"
            description="Add the first advance for this employee."
            action={
              <Button
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add advance
              </Button>
            }
          />
        ) : isMobile ? (
          <RecordCardList>
            {advances.map((advance) => (
              <RecordCard
                key={advance.id}
                title={formatDateTime(advance.dateTime)}
                badge={
                  <Badge variant={advance.type === 'CASH' ? 'secondary' : 'default'}>{advance.type}</Badge>
                }
                value={formatMoney(advance.amount)}
                valueLabel="Amount"
                fields={[
                  { label: 'Note', value: advance.note ?? '—', wide: true },
                  {
                    label: 'Attachment',
                    value: advance.attachmentPath ? (
                      <a
                        href={fileUrl(advance.attachmentPath) ?? '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        Open
                      </a>
                    ) : (
                      '—'
                    ),
                    wide: true,
                  },
                ]}
                actions={
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditing(advance);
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
                      onClick={() => setPendingDelete(advance)}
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
                <TableHead className="w-[9rem] text-right">Amount</TableHead>
                <TableHead className="w-[6.5rem]">Type</TableHead>
                <TableHead className="w-[13rem]">Date &amp; time</TableHead>
                <TableHead>Note</TableHead>
                <TableHead className="w-[6rem]">Attachment</TableHead>
                <TableHead className="w-[90px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {advances.map((advance) => (
                <TableRow key={advance.id}>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatMoney(advance.amount)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={advance.type === 'CASH' ? 'secondary' : 'default'}>{advance.type}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {formatDateTime(advance.dateTime)}
                  </TableCell>
                  <TableCell className="max-w-[18rem]">
                    <span className="block truncate text-sm text-muted-foreground">
                      {advance.note ?? '—'}
                    </span>
                  </TableCell>
                  <TableCell>
                    {advance.attachmentPath ? (
                      <a
                        href={fileUrl(advance.attachmentPath) ?? '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        Open
                      </a>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Edit advance"
                        onClick={() => {
                          setEditing(advance);
                          setDialogOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete advance"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setPendingDelete(advance)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                {/* Amount leads the table now, so the total sits first and the
                    label follows it rather than the other way round. */}
                <TableCell className="text-right font-semibold">{formatMoney(total)}</TableCell>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Total · {advances.length} {advances.length === 1 ? 'advance' : 'advances'}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </Card>

      <AdvanceDialog
        open={dialogOpen}
        advance={editing}
        employees={employee ? [employee] : []}
        lockedEmployeeId={employeeId}
        onOpenChange={setDialogOpen}
        onSaved={refetch}
      />

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this advance?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete
                ? `${formatMoney(pendingDelete.amount)} dated ${formatDateTime(pendingDelete.dateTime)} will be removed. Salary already generated for that month will not change until you regenerate it.`
                : ''}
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
