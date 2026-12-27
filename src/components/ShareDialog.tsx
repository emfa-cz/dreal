import { useEffect, useState } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { api, ApiError, errorMessage } from '../lib/api';
import type { DirectoryUser, DreamDetail, DreamSharesPayload } from '../lib/types';
import { useToast } from '../contexts/ToastContext';
import { Dialog } from './ui/Dialog';
import { VisibilityFields } from './VisibilityFields';

interface ShareDialogProps {
  open: boolean;
  dream: DreamDetail;
  onClose: () => void;
  onUpdated: (dream: DreamDetail) => void;
}

export function ShareDialog({ open, dream, onClose, onUpdated }: ShareDialogProps) {
  const { toast } = useToast();
  const [visibility, setVisibility] = useState(dream.visibility);
  const [allowComments, setAllowComments] = useState(dream.allowComments);
  const [selectedIds, setSelectedIds] = useState<string[]>(dream.shares.map((person) => person.id));
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setVisibility(dream.visibility);
    setAllowComments(dream.allowComments);
    setSelectedIds(dream.shares.map((person) => person.id));
    setError(null);
    setRecipientsError(null);
  }, [open, dream]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setLoadingDirectory(true);
    api<{ users: DirectoryUser[] }>('/api/users/directory', { signal: controller.signal })
      .then((response) => {
        setDirectory(response.users);
      })
      .catch((caught) => {
        if ((caught as { name?: string }).name !== 'AbortError') {
          setError(errorMessage(caught, 'Could not load the member list.'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDirectory(false);
      });
    return () => controller.abort();
  }, [open]);

  async function handleSave() {
    setError(null);
    setRecipientsError(null);
    if (visibility === 'users' && selectedIds.length === 0) {
      setRecipientsError('Choose at least one person, or change who can see this dream.');
      return;
    }
    setSaving(true);
    try {
      const payload: DreamSharesPayload = {
        visibility,
        allowComments,
        sharedWithUserIds: visibility === 'users' ? selectedIds : [],
      };
      const response = await api<{ dream: DreamDetail }>(`/api/dreams/${dream.id}/shares`, {
        method: 'PUT',
        body: payload,
      });
      onUpdated(response.dream);
      toast({
        tone: 'success',
        title: visibility === 'private' ? 'Dream is private again' : 'Sharing updated',
        description:
          visibility === 'private'
            ? 'Only you can see this dream now.'
            : visibility === 'members'
              ? 'All active members can now read it.'
              : `${selectedIds.length} ${selectedIds.length === 1 ? 'person can' : 'people can'} now read it.`,
      });
      onClose();
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors?.sharedWithUserIds) {
        setRecipientsError(caught.fieldErrors.sharedWithUserIds);
      }
      setError(errorMessage(caught, 'Could not update sharing. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Sharing & comments"
      description="You stay in control. Change who can see this dream at any time."
      width={540}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : null}
            {saving ? 'Saving…' : 'Save sharing'}
          </button>
        </>
      }
    >
      <div className="grid gap-4">
        {error ? (
          <div className="callout callout-danger" role="alert">
            <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}
        <VisibilityFields
          visibility={visibility}
          onVisibilityChange={(next) => {
            setVisibility(next);
            setRecipientsError(null);
          }}
          directory={directory}
          selectedIds={selectedIds}
          onSelectedIdsChange={(ids) => {
            setSelectedIds(ids);
            setRecipientsError(null);
          }}
          allowComments={allowComments}
          onAllowCommentsChange={setAllowComments}
          directoryLoading={loadingDirectory}
          error={recipientsError}
        />
      </div>
    </Dialog>
  );
}
