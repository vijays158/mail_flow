import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import Modal from '../ui/Modal';
import Input from '../ui/Input';
import Button from '../ui/Button';
import TagInput from '../ui/TagInput';
import { useToast } from '../../hooks/useToast';
import { createContact, updateContact } from '../../services/contact.service';
import { emailRules, applyServerErrors } from '../../utils/validation';

const EMPTY = { name: '', email: '', tags: [] };

// One form for both "Add contact" and "Edit contact" (when `contact` is given).
export default function ContactFormModal({ open, contact, tagSuggestions, onClose, onSaved }) {
  const toast = useToast();
  const isEdit = Boolean(contact);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: EMPTY });

  // Fill the form whenever it opens (empty for "add", the contact's values for "edit").
  useEffect(() => {
    if (open) reset(contact ? { name: contact.name, email: contact.email, tags: contact.tags } : EMPTY);
  }, [open, contact, reset]);

  async function onSubmit(values) {
    const payload = { name: values.name.trim(), email: values.email.trim(), tags: values.tags };
    try {
      const saved = isEdit ? await updateContact(contact.id, payload) : await createContact(payload);
      toast.success(isEdit ? 'Contact updated' : 'Contact added');
      onSaved(saved);
    } catch (err) {
      if (err.status === 409) setError('email', { message: err.message });
      else if (!applyServerErrors(err, setError)) toast.error(err.message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit contact' : 'Add contact'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="contact-form" loading={isSubmitting}>
            {isEdit ? 'Save changes' : 'Add contact'}
          </Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input
          label="Name"
          autoFocus
          error={errors.name?.message}
          {...register('name', {
            required: 'Name is required',
            validate: (v) => v.trim().length > 0 || 'Name is required',
            maxLength: { value: 100, message: 'Name must be at most 100 characters' },
          })}
        />
        <Input label="Email" type="email" error={errors.email?.message} {...register('email', emailRules)} />
        <Controller
          name="tags"
          control={control}
          render={({ field }) => (
            <TagInput label="Tags" value={field.value} onChange={field.onChange} suggestions={tagSuggestions} error={errors.tags?.message} />
          )}
        />
      </form>
    </Modal>
  );
}
