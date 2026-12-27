import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BedDouble,
  CircleAlert,
  Clock,
  Compass,
  Eye,
  LoaderCircle,
  Lock,
  MessageCircle,
  Pencil,
  Send,
  Share2,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { api, ApiError, errorMessage } from '../lib/api';
import {
  SCALE_DEFINITIONS,
  cn,
  formatLongDate,
  formatTimestamp,
  pluralize,
  scaleLabel,
  timeAgo,
  type ScaleDefinition,
} from '../lib/format';
import { REACTION_META, REACTION_ORDER, VISIBILITY_META } from '../lib/dreamMeta';
import type { Comment, DreamDetail, Social } from '../lib/types';
import { Avatar } from '../components/Avatar';
import { Markdown } from '../components/Markdown';
import { ShareDialog } from '../components/ShareDialog';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TypeBadges } from '../components/ui/TypeBadge';

function DetailSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading dream">
      <div className="skeleton h-4 w-24" />
      <div className="grid gap-3">
        <div className="skeleton h-3 w-44" />
        <div className="skeleton h-11 w-4/5 max-w-2xl" />
        <div className="flex gap-2">
          <div className="skeleton h-6 w-20" />
          <div className="skeleton h-6 w-24" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="panel h-[480px] p-7">
          <div className="skeleton h-4 w-full" />
          <div className="skeleton mt-3 h-4 w-11/12" />
          <div className="skeleton mt-3 h-4 w-4/5" />
          <div className="skeleton mt-6 h-4 w-full" />
          <div className="skeleton mt-3 h-4 w-2/3" />
        </div>
        <div className="panel h-[420px] p-5">
          <div className="skeleton h-4 w-28" />
          <div className="skeleton mt-4 h-[330px] w-full" />
        </div>
      </div>
    </div>
  );
}

function MetricRow({
  label,
  value,
  def,
}: {
  label: string;
  value: number;
  def?: ScaleDefinition;
}) {
  return (
    <div className="grid gap-1.5 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.78rem] font-semibold text-ink-2">{label}</span>
        <span className="text-[0.75rem] font-bold text-ink">
          {def ? scaleLabel(def, value) : `${value} / 5`}
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-field">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${(Math.min(5, Math.max(1, value)) / 5) * 100}%` }}
            aria-hidden="true"
          />
        </div>
        <span className="w-9 text-right text-[0.68rem] font-semibold tabular-nums text-ink-4">
          {value}/5
        </span>
      </div>
    </div>
  );
}

export function DreamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const { meta } = useAuth();
  const multiUser = meta?.multiUser ?? false;
  const navigate = useNavigate();
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [dream, setDream] = useState<DreamDetail | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<'notfound' | 'error' | null>(null);
  const [loadErrorMessage, setLoadErrorMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useDocumentTitle(dream ? dream.title : 'Dream');

  const [shareOpen, setShareOpen] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [reactionBusy, setReactionBusy] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentToDelete, setCommentToDelete] = useState<Comment | null>(null);
  const [commentDeleteBusy, setCommentDeleteBusy] = useState(false);
  const [commentDeleteError, setCommentDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setLoadErrorMessage('');
    Promise.all([
      api<{ dream: DreamDetail }>(`/api/dreams/${id}`, { signal: controller.signal }),
      api<{ comments: Comment[] }>(`/api/dreams/${id}/comments`, { signal: controller.signal }),
    ])
      .then(([dreamResponse, commentsResponse]) => {
        setDream(dreamResponse.dream);
        setComments(commentsResponse.comments);
      })
      .catch((caught) => {
        if ((caught as { name?: string }).name === 'AbortError') return;
        if (caught instanceof ApiError && (caught.status === 404 || caught.status === 403)) {
          setLoadError('notfound');
        } else {
          setLoadError('error');
          setLoadErrorMessage(errorMessage(caught, 'Could not load this dream.'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const adjustCommentCount = useCallback((delta: number) => {
    setDream((current) =>
      current
        ? {
            ...current,
            commentCount: Math.max(0, current.commentCount + delta),
            social: {
              ...current.social,
              commentCount: Math.max(0, current.social.commentCount + delta),
            },
          }
        : current,
    );
  }, []);

  async function toggleFavorite() {
    if (!dream || favoriteBusy || !dream.isOwner) return;
    const nextFavorite = !dream.favorite;
    setFavoriteBusy(true);
    setDream((current) => (current ? { ...current, favorite: nextFavorite } : current));
    try {
      const response = await api<{ id: string; favorite: boolean }>(
        `/api/dreams/${dream.id}/favorite`,
        { method: 'PATCH', body: { favorite: nextFavorite } },
      );
      setDream((current) => (current ? { ...current, favorite: response.favorite } : current));
    } catch (caught) {
      setDream((current) => (current ? { ...current, favorite: dream.favorite } : current));
      toast({
        tone: 'error',
        title: 'Could not update favorite',
        description: errorMessage(caught),
      });
    } finally {
      setFavoriteBusy(false);
    }
  }

  async function handleDeleteDream() {
    if (!dream) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api<{ ok: true }>(`/api/dreams/${dream.id}`, { method: 'DELETE' });
      toast({ tone: 'success', title: 'Dream deleted', description: 'It has been removed from your journal.' });
      setDeleteOpen(false);
      navigate(dream.isOwner ? '/journal' : '/shared', { replace: true });
    } catch (caught) {
      setDeleteError(errorMessage(caught, 'Could not delete this dream. Please try again.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleReaction(reaction: (typeof REACTION_ORDER)[number]) {
    if (!dream || reactionBusy || !dream.permissions.canReact) return;
    setReactionBusy(true);
    const next = dream.social.myReaction === reaction ? null : reaction;
    try {
      const response = await api<{ social: Social }>(`/api/dreams/${dream.id}/reaction`, {
        method: 'PUT',
        body: { reaction: next },
      });
      setDream((current) => (current ? { ...current, social: response.social } : current));
    } catch (caught) {
      toast({ tone: 'error', title: 'Could not add your reaction', description: errorMessage(caught) });
    } finally {
      setReactionBusy(false);
    }
  }

  async function handleAddComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dream || commentBusy) return;
    const body = commentBody.trim();
    if (!body) {
      setCommentError('Write a comment first.');
      return;
    }
    if (body.length > 2000) {
      setCommentError('Comments can be up to 2,000 characters.');
      return;
    }
    setCommentBusy(true);
    setCommentError(null);
    try {
      const response = await api<{ comment: Comment }>(`/api/dreams/${dream.id}/comments`, {
        method: 'POST',
        body: { body },
      });
      setComments((current) => [...current, response.comment]);
      adjustCommentCount(1);
      setCommentBody('');
      toast({ tone: 'success', title: 'Comment added' });
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors?.body) {
        setCommentError(caught.fieldErrors.body);
      } else {
        setCommentError(errorMessage(caught, 'Could not post your comment. Please try again.'));
      }
    } finally {
      setCommentBusy(false);
    }
  }

  async function handleDeleteComment() {
    if (!commentToDelete) return;
    setCommentDeleteBusy(true);
    setCommentDeleteError(null);
    try {
      await api<{ ok: true }>(`/api/comments/${commentToDelete.id}`, { method: 'DELETE' });
      setComments((current) => current.filter((comment) => comment.id !== commentToDelete.id));
      adjustCommentCount(-1);
      setCommentToDelete(null);
      toast({ tone: 'success', title: 'Comment deleted' });
    } catch (caught) {
      setCommentDeleteError(errorMessage(caught, 'Could not delete this comment.'));
    } finally {
      setCommentDeleteBusy(false);
    }
  }

  if (loading && !dream) return <DetailSkeleton />;

  if (loadError === 'notfound' || (!dream && !loading)) {
    return (
      <div className="panel mx-auto mt-8 grid max-w-xl place-items-center gap-3 p-9 text-center">
        <div className="empty-orb">
          <Lock size={24} aria-hidden="true" />
        </div>
        <h1 className="display text-[1.75rem]">This dream isn’t available</h1>
        <p className="lede max-w-md text-[0.88rem]">
          {loadError === 'notfound'
            ? 'It may have been deleted, kept private, or shared with other people only.'
            : loadErrorMessage || 'Could not load this dream right now.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <Link to="/journal" className="btn btn-secondary">
            Back to my dreams
          </Link>
          <Link to="/shared" className="btn btn-primary">
            Shared with me
          </Link>
        </div>
      </div>
    );
  }

  if (!dream) return null;

  const { social, permissions, shares } = dream;
  const visibilityMeta = VISIBILITY_META[dream.visibility];
  const VisibilityIcon = visibilityMeta.icon;
  const isLucid = dream.lucidity !== null;
  const backHref = dream.isOwner ? '/journal' : '/shared';
  const canPostComment = dream.isOwner || permissions.canComment;
  const commentPlaceholder = dream.isOwner
    ? 'Add a note to yourself about this dream…'
    : 'Leave a thoughtful comment…';
  const hasAnyReaction = social.reactionTotal > 0;

  return (
    <div>
      <Link
        to={backHref}
        className="mb-4 inline-flex items-center gap-1.5 text-[0.79rem] font-semibold text-ink-3 transition-colors hover:text-ink"
      >
        <ArrowLeft size={14} aria-hidden="true" />
        {dream.isOwner ? 'Back to my dreams' : 'Back to shared with me'}
      </Link>

      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10.5px] font-bold uppercase tracking-[0.15em] text-ink-3">
          <span className="eyebrow eyebrow-dot">{formatLongDate(dream.dreamDate)}</span>
          {dream.dreamTime ? (
            <span className="inline-flex items-center gap-1 tracking-[0.08em] text-ink-4">
              <Clock size={12} aria-hidden="true" />
              {dream.dreamTime}
            </span>
          ) : null}
          {dream.favorite ? (
            <span className="inline-flex items-center gap-1 text-warn">
              <Star size={12} className="fill-current" aria-hidden="true" />
              Favorite
            </span>
          ) : null}
        </div>

        <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 max-w-3xl">
            <h1 className="display text-balance break-words text-[2.15rem] leading-[1.08] sm:text-[2.75rem]">
              {dream.title}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <TypeBadges types={dream.types} />
              {dream.tags.map((tag) =>
                dream.isOwner ? (
                  <Link
                    key={tag.id ?? tag.name}
                    to={`/journal?tag=${encodeURIComponent(tag.name)}`}
                    className="chip chip-tag !h-6 !px-2 text-[0.7rem] transition-colors hover:!border-accent/40 hover:!text-accent"
                    title={`See dreams tagged #${tag.name}`}
                  >
                    {tag.name}
                  </Link>
                ) : (
                  <span key={tag.id ?? tag.name} className="chip chip-tag !h-6 !px-2 text-[0.7rem]">
                    {tag.name}
                  </span>
                ),
              )}
            </div>
          </div>

          {dream.isOwner ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-lg"
                onClick={toggleFavorite}
                disabled={favoriteBusy}
                aria-pressed={dream.favorite}
                aria-label={dream.favorite ? 'Remove from favorites' : 'Add to favorites'}
                title={dream.favorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Star
                  size={19}
                  className={cn('transition-colors', dream.favorite ? 'fill-warn text-warn' : 'text-ink-3')}
                  aria-hidden="true"
                />
              </button>
              <Link to={`/journal/${dream.id}/edit`} className="btn btn-secondary">
                <Pencil size={15} aria-hidden="true" />
                Edit
              </Link>
              {multiUser ? (
                <button type="button" className="btn btn-primary" onClick={() => setShareOpen(true)}>
                  <Share2 size={15} aria-hidden="true" />
                  Share
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-danger btn-icon btn-lg"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
                aria-label="Delete dream"
                title="Delete dream"
              >
                <Trash2 size={17} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-field px-3.5 py-2.5">
              <Avatar name={dream.owner.displayName} />
              <div className="min-w-0">
                <div className="text-[0.7rem] font-bold uppercase tracking-[0.12em] text-ink-4">Shared by</div>
                <div className="truncate text-[0.84rem] font-bold leading-tight text-ink">
                  {dream.owner.displayName}
                </div>
                <div className="truncate text-[0.7rem] text-ink-3">@{dream.owner.username}</div>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_308px]">
        {/* Main column: reading + social */}
        <div className="grid min-w-0 gap-6">
          <article className="panel p-5 sm:p-8" aria-label="Dream description">
            {dream.content.trim() ? (
              <Markdown>{dream.content}</Markdown>
            ) : (
              <p className="prose-dream italic text-ink-4">
                This dream has no written description yet — just the title and its details.
              </p>
            )}
          </article>

          {multiUser ? (
          <section className="panel overflow-hidden" aria-labelledby="social-title">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="social-title" className="display text-[1.45rem]">
                  Reactions &amp; comments
                </h2>
                <span className="text-[0.73rem] font-semibold text-ink-3">
                  {pluralize(social.commentCount, 'comment')} ·{' '}
                  {social.reactionTotal === 1 ? '1 reaction' : `${social.reactionTotal} reactions`}
                </span>
              </div>
            </div>

            <div className="grid gap-6 p-5 sm:p-6">
              {/* Reactions */}
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <h3 className="text-[0.79rem] font-bold uppercase tracking-[0.12em] text-ink-3">
                    {dream.isOwner ? 'How readers felt' : 'Send a feeling'}
                  </h3>
                  {!dream.isOwner && permissions.canReact ? (
                    <span className="text-[0.7rem] text-ink-4">One reaction each · tap again to undo</span>
                  ) : null}
                </div>

                {dream.visibility === 'private' && dream.isOwner ? (
                  <div className="callout">
                    <Lock size={15} className="shrink-0 text-ink-3" aria-hidden="true" />
                    <span className="flex-1">
                      This dream is private, so nobody else can react or comment yet.
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm shrink-0"
                      onClick={() => setShareOpen(true)}
                    >
                      Share it
                    </button>
                  </div>
                ) : permissions.canReact ? (
                  <div className="flex flex-wrap gap-2">
                    {REACTION_ORDER.map((reaction) => {
                      const meta = REACTION_META[reaction];
                      const Icon = meta.icon;
                      const count = social.reactionCounts[reaction] ?? 0;
                      const active = social.myReaction === reaction;
                      return (
                        <button
                          key={reaction}
                          type="button"
                          className="reaction-btn"
                          aria-pressed={active}
                          disabled={reactionBusy}
                          onClick={() => handleReaction(reaction)}
                          title={active ? `Remove ${meta.label} reaction` : `React with ${meta.label}`}
                        >
                          <Icon
                            size={15}
                            className={active ? 'fill-current' : ''}
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                          <span>{meta.label}</span>
                          {count > 0 ? (
                            <span className="ml-0.5 rounded-full bg-surface-3 px-1.5 py-0.5 text-[0.67rem] font-bold tabular-nums text-ink-2">
                              {count}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : hasAnyReaction ? (
                  <div className="flex flex-wrap gap-2">
                    {REACTION_ORDER.filter((reaction) => (social.reactionCounts[reaction] ?? 0) > 0).map(
                      (reaction) => {
                        const meta = REACTION_META[reaction];
                        const Icon = meta.icon;
                        return (
                          <span key={reaction} className="reaction-static">
                            <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                            <span>{meta.label}</span>
                            <strong className="tabular-nums text-ink">
                              {social.reactionCounts[reaction] ?? 0}
                            </strong>
                          </span>
                        );
                      },
                    )}
                  </div>
                ) : (
                  <p className="text-[0.82rem] text-ink-3">
                    No reactions yet. When people read this dream, their feelings will show up here.
                  </p>
                )}
              </div>

              <div className="divider" />

              {/* Comments */}
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-[0.79rem] font-bold uppercase tracking-[0.12em] text-ink-3">
                  <MessageCircle size={14} aria-hidden="true" />
                  Conversation
                  {comments.length > 0 ? (
                    <span className="rounded-full border border-line bg-surface-2 px-1.5 py-0 text-[0.68rem] font-bold tabular-nums">
                      {comments.length}
                    </span>
                  ) : null}
                </h3>

                {comments.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-[0.82rem] text-ink-3">
                    {dream.visibility === 'private' && dream.isOwner
                      ? 'Your private notes and reflections will live here.'
                      : canPostComment
                        ? 'No comments yet. Be the first to leave a thoughtful note.'
                        : 'No comments yet.'}
                  </p>
                ) : (
                  <ul className="grid gap-4">
                    {comments.map((comment) => (
                      <li key={comment.id} className="flex items-start gap-3">
                        <Avatar name={comment.author.displayName} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-[0.82rem] font-bold text-ink">
                              {comment.author.displayName}
                            </span>
                            <span className="text-[0.71rem] text-ink-4">@{comment.author.username}</span>
                            <span className="text-[0.71rem] text-ink-4" title={formatTimestamp(comment.createdAt)}>
                              · {timeAgo(comment.createdAt)}
                            </span>
                            {comment.canDelete ? (
                              <button
                                type="button"
                                className="ml-auto grid h-7 w-7 place-items-center rounded-lg text-ink-4 transition-colors hover:bg-[var(--danger-soft)] hover:text-danger"
                                onClick={() => {
                                  setCommentDeleteError(null);
                                  setCommentToDelete(comment);
                                }}
                                aria-label="Delete comment"
                                title="Delete comment"
                              >
                                <Trash2 size={13} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-[0.86rem] leading-relaxed text-ink-2">
                            {comment.body}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {dream.isOwner && !dream.allowComments ? (
                  <div className="callout mt-4">
                    <Lock size={14} className="shrink-0 text-ink-3" aria-hidden="true" />
                    <span>
                      Comments are turned off for other members. As the owner, you can still keep private
                      notes here.
                    </span>
                  </div>
                ) : null}

                {canPostComment ? (
                  <form className="mt-4 grid gap-2.5" onSubmit={handleAddComment} noValidate>
                    <label className="field" htmlFor="comment-body">
                      <span className="field-label">
                        {dream.isOwner ? 'Add a note' : 'Add a comment'}
                        <span className="optional tabular-nums">{commentBody.length}/2,000</span>
                      </span>
                      <textarea
                        ref={commentInputRef}
                        id="comment-body"
                        className="textarea !min-h-[88px]"
                        value={commentBody}
                        onChange={(event) => {
                          setCommentBody(event.target.value);
                          if (commentError) setCommentError(null);
                        }}
                        placeholder={commentPlaceholder}
                        maxLength={2000}
                        rows={3}
                      />
                    </label>
                    {commentError ? (
                      <p className="field-error" role="alert">
                        {commentError}
                      </p>
                    ) : null}
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[0.72rem] text-ink-4">
                        {dream.isOwner
                          ? 'Notes are visible to everyone who can see this dream.'
                          : 'Keep it kind — someone shared something personal.'}
                      </span>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm shrink-0"
                        disabled={commentBusy || !commentBody.trim()}
                      >
                        {commentBusy ? (
                          <LoaderCircle size={14} className="spin" aria-hidden="true" />
                        ) : (
                          <Send size={14} aria-hidden="true" />
                        )}
                        {commentBusy ? 'Posting…' : 'Post comment'}
                      </button>
                    </div>
                  </form>
                ) : dream.visibility !== 'private' ? (
                  <div className="callout mt-4">
                    <Lock size={14} className="shrink-0 text-ink-3" aria-hidden="true" />
                    <span>Comments are turned off for this dream.</span>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
          ) : null}
        </div>

        {/* Sidebar */}
        <aside className="grid gap-5" aria-label="Dream details">
          <section className="panel p-5">
            <div className="mb-1 flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg border border-accent/20 bg-accent/10 text-accent">
                <Eye size={14} aria-hidden="true" />
              </span>
              <h2 className="text-[0.86rem] font-bold text-ink">How it felt</h2>
            </div>
            <div className="divide-y divide-line">
              <MetricRow label="Mood" value={dream.mood} def={SCALE_DEFINITIONS.mood} />
              <MetricRow label="Sleep quality" value={dream.sleepQuality} def={SCALE_DEFINITIONS.sleepQuality} />
              <MetricRow label="Dream clarity" value={dream.clarity} def={SCALE_DEFINITIONS.clarity} />
              <MetricRow label="Realism" value={dream.realism} def={SCALE_DEFINITIONS.realism} />
              <MetricRow label="Recall" value={dream.recall} def={SCALE_DEFINITIONS.recall} />
            </div>
            {dream.sleepHours !== null ? (
              <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line bg-field px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-[0.79rem] font-semibold text-ink-2">
                  <BedDouble size={15} className="text-ink-3" aria-hidden="true" />
                  Hours slept
                </span>
                <span className="text-[0.84rem] font-bold tabular-nums text-ink">
                  {dream.sleepHours} h
                </span>
              </div>
            ) : null}
          </section>

          {isLucid ? (
            <section className="panel border-accent/25 p-5">
              <div className="mb-2 flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
                  <Compass size={14} aria-hidden="true" />
                </span>
                <h2 className="text-[0.86rem] font-bold text-ink">Lucid layer</h2>
              </div>
              <div className="divide-y divide-line">
                {dream.lucidity !== null ? (
                  <MetricRow label="Lucidity" value={dream.lucidity} def={SCALE_DEFINITIONS.lucidity} />
                ) : null}
                {dream.control !== null ? (
                  <MetricRow label="Dream control" value={dream.control} def={SCALE_DEFINITIONS.control} />
                ) : null}
              </div>
              {dream.realityCheck ? (
                <div className="mt-3 rounded-xl border border-line bg-field px-3.5 py-3">
                  <div className="text-[0.67rem] font-bold uppercase tracking-[0.13em] text-ink-4">
                    Reality check
                  </div>
                  <p className="mt-1 text-[0.84rem] font-medium leading-snug text-ink-2">
                    “{dream.realityCheck}”
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          {multiUser ? (
          <section className="panel p-5">
            <h2 className="mb-3 text-[0.86rem] font-bold text-ink">
              {dream.isOwner ? 'Sharing' : 'Access'}
            </h2>
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-ink-2">
                <VisibilityIcon size={14} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[0.82rem] font-bold text-ink">
                  {dream.isOwner ? visibilityMeta.label : `Shared with you by ${dream.owner.displayName}`}
                </div>
                <p className="mt-0.5 text-[0.75rem] leading-relaxed text-ink-3">
                  {dream.isOwner
                    ? visibilityMeta.description
                    : dream.allowComments
                      ? 'Comments are open if you’d like to respond.'
                      : 'Comments are turned off for this dream.'}
                </p>
              </div>
            </div>

            {dream.isOwner && dream.visibility === 'users' && shares.length > 0 ? (
              <ul className="mt-3 grid gap-1.5 border-t border-line pt-3">
                {shares.map((person) => (
                  <li key={person.id} className="flex items-center gap-2">
                    <Avatar name={person.displayName} size="xs" />
                    <span className="min-w-0 truncate text-[0.78rem] font-semibold text-ink-2">
                      {person.displayName}
                    </span>
                    <span className="truncate text-[0.7rem] text-ink-4">@{person.username}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            {dream.isOwner ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-3.5 w-full"
                onClick={() => setShareOpen(true)}
              >
                <Users size={14} aria-hidden="true" />
                Change sharing &amp; comments
              </button>
            ) : null}
          </section>
          ) : null}

          <section className="panel p-5">
            <h2 className="mb-3 text-[0.86rem] font-bold text-ink">Entry details</h2>
            <dl className="grid gap-2.5 text-[0.77rem]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-3">Words</dt>
                <dd className="font-semibold tabular-nums text-ink-2">
                  {pluralize(dream.wordCount, 'word')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-3">Written</dt>
                <dd className="font-semibold text-ink-2">{formatTimestamp(dream.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-3">Updated</dt>
                <dd className="font-semibold text-ink-2">{formatTimestamp(dream.updatedAt)}</dd>
              </div>
              {dream.isOwner ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-3">Comments</dt>
                  <dd className="inline-flex items-center gap-1.5 font-semibold text-ink-2">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        dream.allowComments ? 'bg-success' : 'bg-ink-4',
                      )}
                      aria-hidden="true"
                    />
                    {dream.allowComments ? 'Allowed' : 'Off for others'}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        </aside>
      </div>

      {dream.isOwner && multiUser ? (
        <ShareDialog
          open={shareOpen}
          dream={dream}
          onClose={() => setShareOpen(false)}
          onUpdated={(updated) => setDream(updated)}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this dream?"
        description={
          <>
            <strong className="font-bold text-ink">“{dream.title}”</strong> will be permanently removed,
            along with its comments, reactions and sharing settings. This can’t be undone.
          </>
        }
        confirmLabel={deleteBusy ? 'Deleting…' : 'Delete forever'}
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          if (deleteBusy) return;
          setDeleteOpen(false);
          setDeleteError(null);
        }}
        onConfirm={handleDeleteDream}
      />

      <ConfirmDialog
        open={commentToDelete !== null}
        title="Delete this comment?"
        description="The comment will be removed for everyone. This can’t be undone."
        confirmLabel={commentDeleteBusy ? 'Deleting…' : 'Delete comment'}
        busy={commentDeleteBusy}
        error={commentDeleteError}
        onCancel={() => {
          if (commentDeleteBusy) return;
          setCommentToDelete(null);
          setCommentDeleteError(null);
        }}
        onConfirm={handleDeleteComment}
      />
    </div>
  );
}
