import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Check, GripVertical, Pencil, Trash2, Plus, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { CopyTarget } from '@/api/targets';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: CopyTarget[];
  onSave: (targets: CopyTarget[]) => Promise<void> | void;
  saving?: boolean;
};

/**
 * Kopierziele pflegen (nur AET).
 *
 * Diese Liste liegt serverseitig, damit sie alle Benutzer sehen — anders als
 * die Orthanc-Modalitäten brauchen diese Ziele keine Adresse.
 */
export default function TargetsDialog({ open, onOpenChange, targets, onSave, saving }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<CopyTarget[]>(targets);
  const [aet, setAet] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [editingAet, setEditingAet] = useState<string | null>(null);
  const [editAet, setEditAet] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editError, setEditError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (open) {
      setDraft(targets);
      setAet('');
      setLabel('');
      setError(undefined);
      setEditingAet(null);
      setEditError(undefined);
    }
  }, [open, targets]);

  const validateAet = (value: string, ignore?: string): string | undefined => {
    if (!value) return t('targets.errAet', { defaultValue: 'Please enter an AE title.' });
    if (value.length > 16) {
      return t('targets.errAetLength', { defaultValue: 'An AE title has at most 16 characters.' });
    }
    if (draft.some((entry) => entry.aet === value && entry.aet !== ignore)) {
      return t('targets.errDuplicate', { defaultValue: 'This AE title already exists.' });
    }
    return undefined;
  };

  const add = () => {
    const cleanAet = aet.trim();
    const cleanLabel = label.trim();
    const problem = validateAet(cleanAet);
    if (problem) {
      setError(problem);
      return;
    }
    setDraft([...draft, { aet: cleanAet, label: cleanLabel || cleanAet }]);
    setAet('');
    setLabel('');
    setError(undefined);
  };

  const remove = (target: string) => setDraft(draft.filter((entry) => entry.aet !== target));

  const startEdit = (entry: CopyTarget) => {
    setEditingAet(entry.aet);
    setEditAet(entry.aet);
    setEditLabel(entry.label ?? entry.aet);
    setEditError(undefined);
  };

  const cancelEdit = () => {
    setEditingAet(null);
    setEditError(undefined);
  };

  const applyEdit = () => {
    if (editingAet === null) return;
    const cleanAet = editAet.trim();
    const cleanLabel = editLabel.trim();
    const problem = validateAet(cleanAet, editingAet);
    if (problem) {
      setEditError(problem);
      return;
    }
    setDraft(
      draft.map((entry) =>
        entry.aet === editingAet ? { aet: cleanAet, label: cleanLabel || cleanAet } : entry,
      ),
    );
    cancelEdit();
  };

  const move = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= draft.length || fromIndex === toIndex) return;
    setDraft((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{t('targets.title', { defaultValue: 'Copy targets' })}</DialogTitle>
          <DialogDescription>
            {t('targets.description', {
              defaultValue:
                'Destinations the archive delivers to. Only the AE title is needed — the archive knows the address. Visible to all users.',
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              className="h-9 sm:w-[200px] font-mono"
              placeholder={t('targets.aetPlaceholder', { defaultValue: 'AE title (max. 16)' })}
              aria-label={t('targets.aet', { defaultValue: 'AE title' })}
              value={aet}
              onChange={(e) => setAet(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
              }}
            />
            <Input
              className="h-9 flex-1"
              placeholder={t('targets.labelPlaceholder', { defaultValue: 'Label (e.g. house or department)' })}
              aria-label={t('targets.label', { defaultValue: 'Label' })}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
              }}
            />
            <Button variant="outline" className="h-9 gap-1.5" onClick={add}>
              <Plus className="h-4 w-4" />
              {t('targets.add', { defaultValue: 'Add' })}
            </Button>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <ul className="divide-y rounded-md border">
            {draft.length === 0 && (
              <li className="p-3 text-sm text-muted-foreground">
                {t('targets.empty', { defaultValue: 'No targets yet.' })}
              </li>
            )}
            {draft.map((entry, index) => (
              <li
                key={entry.aet}
                draggable={editingAet === null}
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null && dragIndex !== index) {
                    move(dragIndex, index);
                  }
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className="p-2 text-sm hover:bg-muted/30"
              >
                {editingAet === entry.aet ? (
                  <div className="space-y-1">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <Input
                        className="h-8 sm:w-[180px] font-mono"
                        aria-label={t('targets.aet', { defaultValue: 'AE title' })}
                        value={editAet}
                        onChange={(e) => setEditAet(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') applyEdit();
                          if (e.key === 'Escape') cancelEdit();
                        }}
                      />
                      <Input
                        className="h-8 flex-1"
                        aria-label={t('targets.label', { defaultValue: 'Label' })}
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') applyEdit();
                          if (e.key === 'Escape') cancelEdit();
                        }}
                      />
                      <div className="flex items-center gap-0.5 shrink-0 self-end sm:self-auto">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          aria-label={t('targets.apply', { defaultValue: 'Apply' })}
                          title={t('targets.apply', { defaultValue: 'Apply' })}
                          onClick={applyEdit}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          aria-label={t('targets.cancel', { defaultValue: 'Cancel' })}
                          title={t('targets.cancel', { defaultValue: 'Cancel' })}
                          onClick={cancelEdit}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    {editError && <p className="text-xs text-destructive">{editError}</p>}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <GripVertical className="h-3.5 w-3.5 text-muted-foreground shrink-0 cursor-grab" aria-hidden="true" />
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{entry.label ?? entry.aet}</span>
                        <span className="ml-2 font-mono text-xs text-muted-foreground">{entry.aet}</span>
                      </span>
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        aria-label={t('targets.edit', { defaultValue: 'Edit {{aet}}', aet: entry.aet })}
                        title={t('targets.edit', { defaultValue: 'Edit {{aet}}', aet: entry.aet })}
                        onClick={() => startEdit(entry)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        disabled={index === 0}
                        aria-label={t('targets.moveUp', { defaultValue: 'Move {{aet}} up', aet: entry.aet })}
                        title={t('targets.moveUp', { defaultValue: 'Move {{aet}} up', aet: entry.aet })}
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        disabled={index === draft.length - 1}
                        aria-label={t('targets.moveDown', { defaultValue: 'Move {{aet}} down', aet: entry.aet })}
                        title={t('targets.moveDown', { defaultValue: 'Move {{aet}} down', aet: entry.aet })}
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 text-destructive"
                        aria-label={t('targets.remove', { defaultValue: 'Remove {{aet}}', aet: entry.aet })}
                        title={t('targets.remove', { defaultValue: 'Remove {{aet}}', aet: entry.aet })}
                        onClick={() => remove(entry.aet)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter className="gap-2 pt-2 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('targets.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button disabled={saving} onClick={() => void onSave(draft)}>
            {saving ? t('targets.saving', { defaultValue: 'Saving…' }) : t('targets.save', { defaultValue: 'Save' })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
