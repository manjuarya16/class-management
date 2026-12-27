import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, LoaderCircle, Megaphone, Send } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import RichHtmlEditor from '@/components/RichHtmlEditor';
import {
  createAnnouncement,
  getAnnouncement,
  updateAnnouncement,
} from '@/services/announcementService';
import { showError, showSuccess } from '@/utils/swal';

type AnnouncementForm = {
  title: string;
  message: string;
  expires_at: string;
};

type AnnouncementFieldErrors = {
  title?: string;
  message?: string;
};

const initialForm: AnnouncementForm = { title: '', message: '', expires_at: '' };

const toDateTimeLocal = (value: string) => {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const getMessageTextLength = (value: string) =>
  value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim().length;

const InstituteAnnouncementCreate = () => {
  const navigate = useNavigate();
  const { announcementId } = useParams<{ announcementId: string }>();
  const isEditing = Boolean(announcementId);
  const [form, setForm] = useState<AnnouncementForm>(initialForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<AnnouncementFieldErrors>({});
  const [loadingAnnouncement, setLoadingAnnouncement] = useState(isEditing);
  const [loadedAnnouncementId, setLoadedAnnouncementId] = useState<string | null>(null);
  const messageLength = getMessageTextLength(form.message);

  useEffect(() => {
    if (!announcementId) {
      setLoadingAnnouncement(false);
      setLoadedAnnouncementId(null);
      setForm(initialForm);
      setError('');
      setFieldErrors({});
      return;
    }

    let active = true;
    setLoadingAnnouncement(true);
    setLoadedAnnouncementId(null);
    setError('');
    setFieldErrors({});
    getAnnouncement(announcementId)
      .then(announcement => {
        if (!active) return;
        setForm({
          title: announcement.title,
          message: announcement.message,
          expires_at: announcement.expires_at ? toDateTimeLocal(announcement.expires_at) : '',
        });
        setLoadedAnnouncementId(announcementId);
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load this announcement.');
      })
      .finally(() => {
        if (active) setLoadingAnnouncement(false);
      });

    return () => { active = false; };
  }, [announcementId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextFieldErrors: AnnouncementFieldErrors = {};
    if (!form.title.trim()) nextFieldErrors.title = 'Announcement title is required.';
    if (messageLength === 0) nextFieldErrors.message = 'Announcement message is required.';
    else if (messageLength > 20_000) nextFieldErrors.message = 'Announcement message cannot exceed 20,000 characters.';
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) {
      setError('');
      return;
    }
    if (!isEditing && form.expires_at && new Date(form.expires_at).getTime() <= Date.now()) {
      setError('Expiry must be a future date and time.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const input = {
        title: form.title,
        message: form.message,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      };
      if (isEditing && announcementId) {
        await updateAnnouncement(announcementId, input);
        showSuccess('Announcement updated', 'The announcement changes have been saved.');
      } else {
        await createAnnouncement(input);
        showSuccess('Announcement published', 'Students can now see this announcement in their portal.');
      }
      navigate('/students/announcements');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Please try again.';
      setError(message);
      showError('Unable to publish announcement', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={isEditing ? 'Edit Student Announcement' : 'Create Student Announcement'} />
      <main className="w-full max-w-5xl space-y-5">
        <Link to="/students/announcements" className="inline-flex items-center rounded-lg px-2 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/5 hover:underline">
          <ArrowLeft className="mr-2 size-4" />Back to announcements
        </Link>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {loadingAnnouncement ? (
          <div className="card flex items-center gap-2 p-5 text-sm text-default-500">
            <LoaderCircle className="size-4 animate-spin" />Loading announcement...
          </div>
        ) : !isEditing || loadedAnnouncementId === announcementId ? (
        <section className="card overflow-hidden rounded-2xl shadow-sm">
          <div className="card-header !flex !items-center !justify-start gap-4 border-b border-default-200 bg-gradient-to-r from-primary/5 via-white to-white px-5 py-5 text-left sm:px-7">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/10"><Megaphone className="size-5" /></span>
          </div>
          <div className="card-body px-5 py-6 sm:px-7 sm:py-7">
            <form onSubmit={event => void handleSubmit(event)} className="space-y-6">
              <div className="space-y-2">
                <label htmlFor="announcement-title" className="block text-sm font-medium text-default-800">
                  Announcement title <span className="text-red-600">*</span>
                </label>
                <input
                  id="announcement-title"
                  maxLength={200}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={fieldErrors.title ? 'announcement-title-error' : undefined}
                  value={form.title}
                  onChange={event => {
                    const title = event.target.value;
                    setForm(current => ({ ...current, title }));
                    if (title.trim()) setFieldErrors(current => ({ ...current, title: undefined }));
                  }}
                  className={`form-input w-full rounded-xl px-4 py-3 focus:ring-primary/20 ${
                    fieldErrors.title
                      ? 'border-red-500 focus:border-red-500'
                      : 'border-default-300 focus:border-primary'
                  }`}
                  placeholder="e.g. Holiday schedule update"
                />
                {fieldErrors.title && (
                  <p id="announcement-title-error" role="alert" className="text-sm text-red-600">{fieldErrors.title}</p>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-default-800">Message <span className="text-red-600">*</span></span>
                  <span className={`text-xs ${messageLength > 20_000 ? 'text-red-600' : 'text-default-400'}`}>
                    {messageLength.toLocaleString()} / 20,000
                  </span>
                </div>
                <RichHtmlEditor
                  value={form.message}
                  onChange={message => {
                    setForm(current => ({ ...current, message }));
                    const nextLength = getMessageTextLength(message);
                    if (nextLength > 0 && nextLength <= 20_000) {
                      setFieldErrors(current => ({ ...current, message: undefined }));
                    } else if (nextLength > 20_000) {
                      setFieldErrors(current => ({ ...current, message: 'Announcement message cannot exceed 20,000 characters.' }));
                    }
                  }}
                  placeholder="Write the details students should know..."
                  helperText="Format your announcement with headings, emphasis, links, lists, and tables."
                  minHeight="220px"
                  templateType="materials"
                  showTemplateButton={false}
                  allowImages={false}
                />
                {fieldErrors.message && (
                  <p role="alert" className="text-sm text-red-600">{fieldErrors.message}</p>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(15rem,0.7fr)] sm:items-end">
                <p className="text-sm leading-6 text-default-500">Your announcement will appear in the student portal as soon as it is published.</p>
                <div className="space-y-2">
                <label htmlFor="announcement-expiry" className="block text-sm font-medium text-default-800">Hide after <span className="font-normal text-default-500">(optional)</span></label>
                <input
                  id="announcement-expiry"
                  type="datetime-local"
                  value={form.expires_at}
                  onChange={event => setForm(current => ({ ...current, expires_at: event.target.value }))}
                  className="form-input w-full rounded-xl border-default-300 px-4 py-3 focus:border-primary focus:ring-primary/20"
                />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-default-200 pt-5">
                <Link to="/students/announcements" className="btn rounded-xl border border-default-200 bg-white text-default-700 hover:bg-default-50">Cancel</Link>
                <button type="submit" disabled={saving} className="btn inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-white shadow-sm transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60">
                  {saving ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <Send className="mr-2 size-4" />}
                  {saving ? (isEditing ? 'Saving...' : 'Publishing...') : (isEditing ? 'Save changes' : 'Publish announcement')}
                </button>
              </div>
            </form>
          </div>
        </section>
        ) : null}
      </main>
    </>
  );
};

export default InstituteAnnouncementCreate;
