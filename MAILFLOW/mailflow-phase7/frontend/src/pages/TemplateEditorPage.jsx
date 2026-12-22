import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import EmptyState from '../components/ui/EmptyState';
import Spinner from '../components/Spinner';
import Icon from '../components/Icon';
import EmailPreview from '../components/templates/EmailPreview';
import { useApiData } from '../hooks/useApiData';
import { useDebounce } from '../hooks/useDebounce';
import { useToast } from '../hooks/useToast';
import { useAuth } from '../hooks/useAuth';
import { getTemplate, createTemplate, updateTemplate, previewTemplate, getPlaceholders } from '../services/template.service';
import { getContacts } from '../services/contact.service';
import { applyServerErrors } from '../utils/validation';
import { cn } from '../utils/cn';

const STARTER = {
  name: '',
  subject: 'You are invited, {{firstName}}!',
  body: 'Hello {{name}},\n\nWe are excited to invite you to our upcoming event!\n\nRegards,\nMailFlow Team',
};

// /app/templates/new  -> create
// /app/templates/:id  -> edit
export default function TemplateEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const templateQuery = useApiData(() => (isNew ? Promise.resolve(null) : getTemplate(id)), [id]);

  if (!isNew && templateQuery.error && !templateQuery.data) {
    return (
      <div className="rounded-xl border border-ink-100 bg-surface">
        <EmptyState
          icon="alert"
          title="Template not found"
          description={templateQuery.error}
          action={<Link to="/app/templates" className="text-sm font-medium text-brand-600">Back to templates</Link>}
        />
      </div>
    );
  }
  if (!isNew && !templateQuery.data) return <Spinner label="Loading template" />;

  // `key` remounts the form when switching templates, so it starts with the right values.
  return <TemplateForm key={id ?? 'new'} template={templateQuery.data} />;
}

function TemplateForm({ template }) {
  const isNew = !template;
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();

  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ defaultValues: template ? { name: template.name, subject: template.subject, body: template.body } : STARTER });

  const subject = useWatch({ control, name: 'subject' });
  const body = useWatch({ control, name: 'body' });

  // --- Live preview (rendered by the server, debounced while typing) ---
  const [contactId, setContactId] = useState('');
  const debouncedSubject = useDebounce(subject, 400);
  const debouncedBody = useDebounce(body, 400);
  const previewQuery = useApiData(
    () => previewTemplate({ subject: debouncedSubject, body: debouncedBody, contactId }),
    [debouncedSubject, debouncedBody, contactId]
  );
  const contactsQuery = useApiData(() => getContacts({ limit: 100 }), []);
  const placeholdersQuery = useApiData(() => getPlaceholders(), []);
  const placeholderErrors = previewQuery.data?.errors ?? [];

  // --- Insert a placeholder at the cursor in the last focused field ---
  const subjectRef = useRef(null);
  const bodyRef = useRef(null);
  const lastFocused = useRef('body');
  const subjectField = register('subject', {
    required: 'Subject is required',
    validate: (v) => v.trim().length > 0 || 'Subject is required',
    maxLength: { value: 200, message: 'Subject must be at most 200 characters' },
  });
  const bodyField = register('body', {
    required: 'Email body is required',
    validate: (v) => v.trim().length > 0 || 'Email body is required',
    maxLength: { value: 20000, message: 'Email body must be at most 20,000 characters' },
  });

  function insertToken(token) {
    const field = lastFocused.current;
    const el = field === 'subject' ? subjectRef.current : bodyRef.current;
    const current = field === 'subject' ? subject : body;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    setValue(field, current.slice(0, start) + token + current.slice(end), { shouldDirty: true, shouldValidate: true });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!isDirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  async function onSubmit(values) {
    const payload = { name: values.name.trim(), subject: values.subject.trim(), body: values.body };
    try {
      if (isNew) {
        const created = await createTemplate(payload);
        toast.success('Template created');
        reset(payload);
        navigate(`/app/templates/${created.id}`, { replace: true });
      } else {
        await updateTemplate(template.id, payload);
        toast.success('Template saved');
        reset(payload);
      }
    } catch (err) {
      if (err.status === 409) setError('name', { message: err.message });
      else if (!applyServerErrors(err, setError)) toast.error(err.message);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/app/templates" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
            <Icon name="arrowLeft" className="h-4 w-4" /> Templates
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{isNew ? 'New template' : template.name}</h1>
        </div>
        <div className="flex items-center gap-3">
          {isDirty && <span className="text-sm text-ink-500">Unsaved changes</span>}
          <Button variant="secondary" onClick={() => navigate('/app/templates')}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting} disabled={!isNew && !isDirty}>
            {isNew ? 'Create template' : 'Save changes'}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Editor */}
        <div className="space-y-5 rounded-xl border border-ink-100 bg-surface p-6 shadow-sm">
          <Input
            label="Template name"
            placeholder="e.g. Event invitation"
            hint="Only you see this name."
            error={errors.name?.message}
            {...register('name', {
              required: 'Template name is required',
              validate: (v) => v.trim().length > 0 || 'Template name is required',
              maxLength: { value: 100, message: 'Name must be at most 100 characters' },
            })}
          />
          <Input
            label="Email subject"
            error={errors.subject?.message}
            {...subjectField}
            ref={(el) => {
              subjectField.ref(el);
              subjectRef.current = el;
            }}
            onFocus={() => (lastFocused.current = 'subject')}
          />

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="template-body" className="text-sm font-medium text-ink-700">
                Email body
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-500">Insert:</span>
                {(placeholdersQuery.data ?? []).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    title={p.description}
                    onMouseDown={(e) => e.preventDefault()} // keep the cursor where it is
                    onClick={() => insertToken(p.token)}
                    className="rounded-md bg-brand-50 px-2 py-0.5 font-mono text-xs text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100"
                  >
                    {p.token}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="template-body"
              rows={16}
              {...bodyField}
              ref={(el) => {
                bodyField.ref(el);
                bodyRef.current = el;
              }}
              onFocus={() => (lastFocused.current = 'body')}
              aria-invalid={errors.body ? 'true' : undefined}
              className={cn(
                'block w-full rounded-lg border bg-surface px-3 py-2.5 font-mono text-sm leading-6 focus:ring-2 focus:outline-none',
                errors.body ? 'border-red-400 focus:ring-red-200' : 'border-ink-300 focus:border-brand-500 focus:ring-brand-100'
              )}
            />
            {errors.body && <p className="mt-1.5 text-sm text-red-600">{errors.body.message}</p>}
            {placeholderErrors.length > 0 && (
              <div role="alert" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {placeholderErrors.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs leading-5 text-ink-500">
              Formatting: <code className="text-ink-700">**bold**</code>, <code className="text-ink-700">*italic*</code>,{' '}
              <code className="text-ink-700">[link text](https://...)</code>. Leave an empty line to start a new paragraph. HTML is shown as plain text
              for safety.
            </p>
          </div>
        </div>

        {/* Preview */}
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <label htmlFor="preview-contact" className="shrink-0 text-sm text-ink-700">
              Preview as
            </label>
            <Select id="preview-contact" value={contactId} onChange={(e) => setContactId(e.target.value)} className="min-w-0 flex-1">
              <option value="">Sample contact (Priya Sharma)</option>
              {(contactsQuery.data?.contacts ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </Select>
          </div>
          <EmailPreview from={`${user.name} via MailFlow`} preview={previewQuery.data?.preview} loading={previewQuery.loading} />
        </div>
      </div>
    </form>
  );
}
