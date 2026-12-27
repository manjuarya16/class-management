import { useMemo, useState } from 'react';
import { Mail, Pencil, Search, Trash2 } from 'lucide-react';

interface TemplateRecord {
  id: string;
  data: Record<string, unknown>;
}

interface EmailTemplatesDirectoryProps {
  records: TemplateRecord[];
  loading: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (record: TemplateRecord) => void;
  onDelete: (record: TemplateRecord) => void | Promise<void>;
}

const getString = (value: unknown): string => typeof value === 'string' ? value : '';

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);

const getPreviewDocument = (body: string): string => {
  const isHtml = /<\s*(?:!doctype|html|head|body|table|div|p|a|h[1-6])\b/i.test(body);
  const content = isHtml
    ? body
    : `<pre style="margin:0;padding:28px;white-space:pre-wrap;font:14px/1.7 Arial,Helvetica,sans-serif;color:#334155;">${escapeHtml(body)}</pre>`;
  const securityMeta =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';">`;

  if (/<html\b/i.test(content)) {
    if (/<head\b/i.test(content)) {
      return content.replace(/<head\b[^>]*>/i, (head) => `${head}${securityMeta}`);
    }
    return content.replace(/<html\b[^>]*>/i, (html) => `${html}<head>${securityMeta}</head>`);
  }

  return `<!doctype html><html><head><meta charset="utf-8">${securityMeta}<style>html,body{margin:0;min-height:100%;background:#fff}</style></head><body>${content}</body></html>`;
};

const EmailTemplatesDirectory = ({
  records,
  loading,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
}: EmailTemplatesDirectoryProps) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return records;
    return records.filter((record) =>
      [record.data.name, record.data.code, record.data.subject, record.data.body]
        .some((value) => getString(value).toLowerCase().includes(query))
    );
  }, [records, search]);
  const selectedTemplate =
    filteredRecords.find((record) => record.id === selectedId) ?? filteredRecords[0] ?? null;

  return (
    <div className="space-y-5">
      <label className="relative block">
        <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input
          aria-label="Search email templates"
          className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search templates..."
          type="search"
          value={search}
        />
      </label>

      <div className="grid gap-5 xl:grid-cols-[minmax(300px,0.8fr)_minmax(0,1.8fr)]">
        <section
          aria-label="Email template list"
          className="space-y-3"
        >
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading templates…
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              {records.length === 0 ? 'No email templates have been added yet.' : 'No templates match your search.'}
            </div>
          ) : filteredRecords.map((record) => {
            const isSelected = selectedTemplate?.id === record.id;
            const isActive = record.data.is_active === true;
            const name = getString(record.data.name) || 'Untitled template';
            const subject = getString(record.data.subject) || 'No subject';
            return (
              <button
                aria-pressed={isSelected}
                className={`flex w-full items-start gap-4 rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/70 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-blue-200 hover:bg-slate-50'
                }`}
                key={record.id}
                onClick={() => setSelectedId(record.id)}
                type="button"
              >
                <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${
                  isSelected ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'
                }`}>
                  <Mail aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">{name}</span>
                  <span className="mt-1 block truncate text-sm text-slate-500">{subject}</span>
                  <span className={`mt-2 block text-xs font-medium ${
                    isActive ? 'text-emerald-700' : 'text-slate-400'
                  }`}>
                    {isActive ? 'Active' : 'Inactive'}
                  </span>
                </span>
              </button>
            );
          })}
        </section>

        <section className="min-h-[520px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {!selectedTemplate ? (
            <div className="flex min-h-[520px] items-center justify-center px-6 text-center text-sm text-slate-500">
              Select a template to preview its email content.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-slate-900">
                    {getString(selectedTemplate.data.name) || 'Untitled template'}
                  </h2>
                  <p className="mt-1 break-words text-sm text-slate-500">
                    {getString(selectedTemplate.data.subject) || 'No subject'}
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    Key: {getString(selectedTemplate.data.code) || '—'}
                    {' · '}
                    {getString(selectedTemplate.data.channel) || 'email'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    selectedTemplate.data.is_active === true
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}>
                    {selectedTemplate.data.is_active === true ? 'Active' : 'Inactive'}
                  </span>
                  {canEdit && (
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      onClick={() => onEdit(selectedTemplate)}
                      type="button"
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Edit
                    </button>
                  )}
                  {canDelete && (
                    <button
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
                      onClick={() => void onDelete(selectedTemplate)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-[70vh] overflow-y-auto bg-slate-50 p-4 sm:p-6">
                <div className="mx-auto max-w-3xl">
                  <div className="mb-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email subject</p>
                    <p className="mt-1 break-words text-sm font-medium text-slate-800">
                      {getString(selectedTemplate.data.subject) || 'No subject'}
                    </p>
                  </div>
                  <iframe
                    className="h-[620px] w-full rounded-2xl border border-slate-200 bg-white shadow-sm"
                    referrerPolicy="no-referrer"
                    sandbox=""
                    srcDoc={getPreviewDocument(
                      getString(selectedTemplate.data.body) || 'This template does not have any message content yet.'
                    )}
                    title={`Preview of ${getString(selectedTemplate.data.name) || 'email template'}`}
                  />
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default EmailTemplatesDirectory;
