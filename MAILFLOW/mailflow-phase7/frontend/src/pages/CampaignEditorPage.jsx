import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import EmptyState from '../components/ui/EmptyState';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import ScheduleModal from '../components/campaigns/ScheduleModal';
import Spinner from '../components/Spinner';
import Icon from '../components/Icon';
import EmailPreview from '../components/templates/EmailPreview';
import ContactPicker from '../components/campaigns/ContactPicker';
import { useApiData } from '../hooks/useApiData';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { getCampaign, createCampaign, updateCampaign, previewAudience, sendCampaign, scheduleCampaign } from '../services/campaign.service';
import { getTemplates, previewTemplate } from '../services/template.service';
import { getContactTags } from '../services/contact.service';
import { applyServerErrors } from '../utils/validation';
import { pluralize } from '../utils/format';
import { cn } from '../utils/cn';

const AUDIENCE_OPTIONS = [
  { value: 'all', title: 'All subscribed contacts', text: 'Everyone on your list who has not unsubscribed.' },
  { value: 'tags', title: 'Contacts with tags', text: 'Contacts that have at least one of the selected tags.' },
  { value: 'contacts', title: 'Specific contacts', text: 'Pick people one by one.' },
];

// /app/campaigns/new and /app/campaigns/:id/edit (drafts only)
export default function CampaignEditorPage() {
  const { id } = useParams();
  const campaignQuery = useApiData(() => (id ? getCampaign(id) : Promise.resolve(null)), [id]);

  if (id && campaignQuery.error && !campaignQuery.data) {
    return (
      <div className="rounded-xl border border-ink-100 bg-surface">
        <EmptyState icon="alert" title="Campaign not found" description={campaignQuery.error} action={<Link to="/app/campaigns" className="text-sm font-medium text-brand-600">Back to campaigns</Link>} />
      </div>
    );
  }
  if (id && !campaignQuery.data) return <Spinner label="Loading campaign" />;
  // Drafts and cancelled campaigns can be edited (saving a cancelled one makes it a draft again).
  if (campaignQuery.data && !['draft', 'cancelled'].includes(campaignQuery.data.status)) {
    return (
      <div className="rounded-xl border border-ink-100 bg-surface">
        <EmptyState
          icon="send"
          title="This campaign can no longer be edited"
          description={
            campaignQuery.data.status === 'scheduled'
              ? 'It is scheduled. Cancel the schedule first, then edit it.'
              : `It is ${campaignQuery.data.status}. Only drafts and cancelled campaigns can be changed.`
          }
          action={<Link to={`/app/campaigns/${id}`} className="text-sm font-medium text-brand-600">View campaign</Link>}
        />
      </div>
    );
  }
  return <CampaignForm key={id ?? 'new'} campaign={campaignQuery.data} />;
}

function CampaignForm({ campaign }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [savedId, setSavedId] = useState(campaign?.id ?? null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleKey, setScheduleKey] = useState(0);

  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    defaultValues: {
      name: campaign?.name ?? '',
      templateId: campaign?.templateId ?? '',
      audienceType: campaign?.audienceType ?? 'all',
      tags: campaign?.tags ?? [],
      contactIds: campaign?.contactIds ?? [],
    },
  });

  const [templateId, audienceType, tags, contactIds] = useWatch({ control, name: ['templateId', 'audienceType', 'tags', 'contactIds'] });
  const audience = { audienceType, tags, contactIds };

  const templatesQuery = useApiData(() => getTemplates(), []);
  const tagsQuery = useApiData(() => getContactTags(), []);
  const audienceQuery = useApiData(() => previewAudience(audience), [audience]);
  const summary = audienceQuery.data;

  // Email preview: the selected template, personalised for the first recipient.
  const template = templatesQuery.data?.find((t) => t.id === templateId);
  const firstRecipient = summary?.sample?.[0];
  const emailPreviewQuery = useApiData(
    () => (template ? previewTemplate({ subject: template.subject, body: template.body, contactId: firstRecipient?.id }) : Promise.resolve(null)),
    [template?.id, firstRecipient?.id]
  );

  // Saves the draft (create or update). Returns the saved campaign, or null if validation failed.
  async function save(values) {
    const payload = { ...values, name: values.name.trim() };
    try {
      const saved = savedId ? await updateCampaign(savedId, payload) : await createCampaign(payload);
      setSavedId(saved.id);
      reset(values);
      return saved;
    } catch (err) {
      if (!applyServerErrors(err, setError)) toast.error(err.message);
      return null;
    }
  }

  async function onSaveDraft(values) {
    const saved = await save(values);
    if (!saved) return;
    toast.success('Draft saved');
    if (!campaign) navigate(`/app/campaigns/${saved.id}/edit`, { replace: true });
  }

  // "Send now": validate the form, then ask for confirmation.
  const onRequestSend = () => setConfirmOpen(true);

  async function confirmSend() {
    setSending(true);
    await handleSubmit(async (values) => {
      const saved = isDirty || !savedId ? await save(values) : { id: savedId };
      if (!saved) return;
      try {
        const started = await sendCampaign(saved.id);
        toast.success(`Sending to ${pluralize(started.totalRecipients, 'recipient')}`);
        navigate(`/app/campaigns/${saved.id}`, { replace: true });
      } catch (err) {
        toast.error(err.message);
      }
    })();
    setSending(false);
    setConfirmOpen(false);
  }

  // "Schedule": validate the form, then pick a time. Saving happens when the time is confirmed.
  function onRequestSchedule() {
    setScheduleKey((k) => k + 1);
    setScheduleOpen(true);
  }

  async function confirmSchedule(date) {
    let saved = null;
    await handleSubmit(async (values) => {
      saved = isDirty || !savedId ? await save(values) : { id: savedId };
    })();
    if (!saved) {
      setScheduleOpen(false);
      return;
    }
    const { recipients } = await scheduleCampaign(saved.id, date); // errors are shown in the dialog
    toast.success(`Scheduled for ${pluralize(recipients, 'recipient')}`);
    navigate(`/app/campaigns/${saved.id}`, { replace: true });
  }

  const templates = templatesQuery.data ?? [];
  const noTemplates = templatesQuery.data && templates.length === 0;
  const canSend = summary && summary.eligible > 0 && templateId;

  return (
    <form onSubmit={handleSubmit(onSaveDraft)} noValidate>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/app/campaigns" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-900">
            <Icon name="arrowLeft" className="h-4 w-4" /> Campaigns
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{campaign ? `Edit ${campaign.name}` : 'New campaign'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isDirty && <span className="text-sm text-ink-500">Unsaved changes</span>}
          <Button type="submit" variant="secondary" loading={isSubmitting && !confirmOpen}>
            Save draft
          </Button>
          <Button variant="secondary" onClick={handleSubmit(onRequestSchedule)} disabled={!canSend}>
            <Icon name="clock" className="h-4 w-4" /> Schedule
          </Button>
          <Button onClick={handleSubmit(onRequestSend)} disabled={!canSend}>
            <Icon name="send" className="h-4 w-4" /> Send now
          </Button>
        </div>
      </div>

      {campaign?.status === 'cancelled' && (
        <p className="mb-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          This campaign was cancelled and nothing was sent. Saving, sending or scheduling it makes it active again.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {/* 1. Details */}
          <section className="space-y-4 rounded-xl border border-ink-100 bg-surface p-6 shadow-sm">
            <h2 className="font-semibold">1. Details</h2>
            <Input
              label="Campaign name"
              placeholder="e.g. Tech Fest 2026 invitation"
              error={errors.name?.message}
              {...register('name', {
                required: 'Campaign name is required',
                validate: (v) => v.trim().length > 0 || 'Campaign name is required',
                maxLength: { value: 120, message: 'Name must be at most 120 characters' },
              })}
            />
            <div>
              <label htmlFor="campaign-template" className="mb-1.5 block text-sm font-medium text-ink-700">
                Email template
              </label>
              {noTemplates ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  You have no templates yet.{' '}
                  <Link to="/app/templates/new" className="font-medium underline">
                    Create a template
                  </Link>{' '}
                  first.
                </p>
              ) : (
                // Controlled (Controller) so the right option shows once the template list has loaded.
                <Controller
                  name="templateId"
                  control={control}
                  rules={{ required: 'Choose a template' }}
                  render={({ field }) => (
                    <Select
                      id="campaign-template"
                      className="w-full"
                      aria-invalid={errors.templateId ? 'true' : undefined}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      ref={field.ref}
                      disabled={!templatesQuery.data}
                    >
                      <option value="">{templatesQuery.data ? 'Choose a template…' : 'Loading templates…'}</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  )}
                />
              )}
              {errors.templateId && <p className="mt-1.5 text-sm text-red-600">{errors.templateId.message}</p>}
            </div>
          </section>

          {/* 2. Recipients */}
          <section className="space-y-4 rounded-xl border border-ink-100 bg-surface p-6 shadow-sm">
            <h2 className="font-semibold">2. Recipients</h2>
            <Controller
              name="audienceType"
              control={control}
              render={({ field }) => (
                <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Audience">
                  {AUDIENCE_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={field.value === o.value}
                      onClick={() => field.onChange(o.value)}
                      className={cn(
                        'rounded-lg border p-3 text-left transition-colors',
                        field.value === o.value ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-ink-300 hover:bg-canvas'
                      )}
                    >
                      <span className="block text-sm font-medium">{o.title}</span>
                      <span className="mt-0.5 block text-xs text-ink-500">{o.text}</span>
                    </button>
                  ))}
                </div>
              )}
            />

            {audienceType === 'tags' && (
              <Controller
                name="tags"
                control={control}
                rules={{ validate: (v) => v.length > 0 || 'Select at least one tag' }}
                render={({ field }) => (
                  <div>
                    {(tagsQuery.data ?? []).length === 0 ? (
                      <p className="text-sm text-ink-500">Your contacts have no tags yet. Add tags on the Contacts page.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {tagsQuery.data.map((t) => {
                          const on = field.value.includes(t.name);
                          return (
                            <button
                              key={t.name}
                              type="button"
                              aria-pressed={on}
                              onClick={() => field.onChange(on ? field.value.filter((x) => x !== t.name) : [...field.value, t.name])}
                              className={cn(
                                'rounded-full px-3 py-1 text-sm ring-1 transition-colors',
                                on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-surface text-ink-700 ring-ink-300 hover:bg-ink-100'
                              )}
                            >
                              {t.name} <span className={on ? 'text-brand-100' : 'text-ink-500'}>{t.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {errors.tags && <p className="mt-1.5 text-sm text-red-600">{errors.tags.message}</p>}
                  </div>
                )}
              />
            )}

            {audienceType === 'contacts' && (
              <Controller
                name="contactIds"
                control={control}
                rules={{ validate: (v) => v.length > 0 || 'Select at least one contact' }}
                render={({ field }) => (
                  <div>
                    <ContactPicker value={field.value} onChange={field.onChange} />
                    {errors.contactIds && <p className="mt-1.5 text-sm text-red-600">{errors.contactIds.message}</p>}
                  </div>
                )}
              />
            )}

            <AudienceSummary summary={summary} loading={audienceQuery.loading} />
          </section>
        </div>

        {/* 3. Preview */}
        <section className="space-y-3">
          <h2 className="font-semibold">3. Preview</h2>
          {template ? (
            <EmailPreview from={`${user.name} via MailFlow`} preview={emailPreviewQuery.data?.preview} loading={emailPreviewQuery.loading} />
          ) : (
            <div className="grid h-80 place-items-center rounded-xl border border-dashed border-ink-300 text-sm text-ink-500">
              Choose a template to see the email
            </div>
          )}
        </section>
      </div>

      <ScheduleModal
        key={scheduleKey}
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        onConfirm={confirmSchedule}
        recipientsText={summary ? `"${template?.name}" will be emailed to ${pluralize(summary.eligible, 'subscribed contact')} on` : ''}
      />

      <ConfirmDialog
        open={confirmOpen}
        title="Send this campaign now?"
        tone="primary"
        confirmLabel={summary ? `Send to ${pluralize(summary.eligible, 'recipient')}` : 'Send'}
        loading={sending}
        onConfirm={confirmSend}
        onClose={() => setConfirmOpen(false)}
        message={
          summary
            ? `"${template?.name}" will be emailed to ${pluralize(summary.eligible, 'subscribed contact')}` +
              (summary.excludedUnsubscribed ? ` (${summary.excludedUnsubscribed} unsubscribed will be skipped)` : '') +
              '. Sending cannot be undone.'
            : ''
        }
      />
    </form>
  );
}

function AudienceSummary({ summary, loading }) {
  if (!summary) return <p className="text-sm text-ink-500">Counting recipients…</p>;
  return (
    <div className={cn('rounded-lg bg-canvas p-4 text-sm', loading && 'opacity-60')}>
      <p>
        <span className="text-lg font-semibold text-ink-900">{summary.eligible.toLocaleString()}</span>{' '}
        <span className="text-ink-700">{summary.eligible === 1 ? 'recipient' : 'recipients'} will receive this campaign</span>
      </p>
      {summary.excludedUnsubscribed > 0 && (
        <p className="mt-1 text-ink-500">{pluralize(summary.excludedUnsubscribed, 'unsubscribed contact')} excluded automatically.</p>
      )}
      {summary.sample.length > 0 && (
        <p className="mt-2 truncate text-ink-500">
          Including {summary.sample.map((c) => c.name).join(', ')}
          {summary.eligible > summary.sample.length ? '…' : ''}
        </p>
      )}
      {summary.eligible === 0 && <p className="mt-1 text-amber-700">No subscribed contacts match. Choose a different audience.</p>}
    </div>
  );
}
