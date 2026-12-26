'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Avatar from '@/components/Avatar';
import Modal from '@/components/Modal';
import { DELETION_EFFECTS } from '@/lib/account-deletion-copy';
import MunicipalityCombobox, { type LocationValue } from '@/components/MunicipalityCombobox';
import OficiosPicker, { type OficiosSelection } from '@/components/OficiosPicker';
import {
  MAX_BIO_LENGTH,
  profileSchema,
  type ProfileCategory,
  type ProfileResponse,
  type ProfileSkill,
} from '@/lib/profile';
import type { TaxonomyCategory } from '@/lib/taxonomy-search';

interface ProfileFormProps {
  profile: ProfileResponse;
  taxonomy: TaxonomyCategory[];
  isAdmin: boolean;
}

type FieldErrors = Record<string, string>;

const inputClass =
  'w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';
const cardClass = 'bg-white rounded-lg shadow p-5 space-y-4';

function formatPhoneForInput(phone: string | null): string {
  return phone ? phone.replace(/^\+57/, '') : '';
}

export default function ProfileForm({ profile, taxonomy, isAdmin }: ProfileFormProps) {
  const router = useRouter();
  const { update } = useSession();

  const [name, setName] = useState(profile.name ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [location, setLocation] = useState<LocationValue | null>(
    profile.municipality_code && profile.department_code
      ? { departmentCode: profile.department_code, municipalityCode: profile.municipality_code }
      : null
  );
  const [selection, setSelection] = useState<OficiosSelection>({
    categoryIds: profile.categories.map((c) => c.id),
    skillIds: profile.skills.map((s) => s.id),
    newSkills: [],
  });
  const [knownCategories, setKnownCategories] = useState<ProfileCategory[]>(profile.categories);
  const [knownSkills, setKnownSkills] = useState<ProfileSkill[]>(profile.skills);
  const [phone, setPhone] = useState(formatPhoneForInput(profile.phone));
  const [consent, setConsent] = useState(!!profile.phone_consent_at);
  const [consentAt, setConsentAt] = useState<string | null>(profile.phone_consent_at);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  // Set by the "Guardar y salir" button just before the form submits.
  const exitAfterSave = useRef(false);

  // Any edit invalidates the "Cambios guardados" banner. Wrapping the setters
  // (instead of an effect on the values) keeps the banner visible after a save
  // that normalizes fields, e.g. the phone being reformatted by the server.
  function edited<T>(setter: (value: T) => void): (value: T) => void {
    return (value: T) => {
      setSuccess(false);
      setter(value);
    };
  }

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSent, setDeleteSent] = useState(false);
  const [deleteBlockers, setDeleteBlockers] = useState<string[]>([]);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const exit = exitAfterSave.current;
    exitAfterSave.current = false;
    setSuccess(false);
    setFormError(null);

    const payload = {
      name,
      bio,
      department_code: location?.departmentCode ?? null,
      municipality_code: location?.municipalityCode ?? null,
      categories: selection.categoryIds,
      skills: selection.skillIds,
      new_skills: selection.newSkills,
      phone: phone.trim() || null,
      phone_consent: consent,
    };

    const validation = profileSchema.safeParse(payload);
    if (!validation.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of validation.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    setSaving(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (Array.isArray(data.fieldErrors)) {
          const fieldErrors: FieldErrors = {};
          for (const item of data.fieldErrors as { path: string; message: string }[]) {
            const key = item.path.split('.')[0] || 'form';
            if (!fieldErrors[key]) fieldErrors[key] = item.message;
          }
          setErrors(fieldErrors);
        }
        setFormError(data.error || 'No se pudo guardar el perfil');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const saved = data.profile as ProfileResponse;
      await update();
      if (exit) {
        router.push('/dashboard');
        return;
      }
      setSelection({
        categoryIds: saved.categories.map((c) => c.id),
        skillIds: saved.skills.map((s) => s.id),
        newSkills: [],
      });
      setKnownCategories(saved.categories);
      setKnownSkills(saved.skills);
      setPhone(formatPhoneForInput(saved.phone));
      setConsent(!!saved.phone_consent_at);
      setConsentAt(saved.phone_consent_at);
      setSuccess(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      router.refresh();
    } catch {
      setFormError('No se pudo guardar el perfil. Intenta de nuevo.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletionRequest(): Promise<void> {
    setDeleting(true);
    setDeleteError(null);
    setDeleteBlockers([]);
    try {
      const res = await fetch('/api/profile/deletion-request', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setDeleteError(data.error || 'No pudimos enviar el correo de confirmación. Intenta de nuevo más tarde.');
        if (res.status === 409 && Array.isArray(data.blockers)) setDeleteBlockers(data.blockers);
        return;
      }
      setDeleteSent(true);
      setDeleteOpen(false);
    } catch {
      setDeleteError('No pudimos enviar el correo de confirmación. Intenta de nuevo más tarde.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {success && (
          <div role="status" className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3">
            <span aria-hidden="true" className="text-xl text-green-600">✓</span>
            <p className="text-base font-semibold text-green-800">Cambios guardados</p>
          </div>
        )}
        {formError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3">
            <p className="text-base font-semibold text-red-800">{formError}</p>
          </div>
        )}
        <section className={cardClass}>
          <h2 className="text-lg font-semibold text-gray-900">Datos básicos</h2>
          <div>
            <label htmlFor="profile-name" className="block text-sm font-medium text-gray-700 mb-1">
              Nombre *
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => edited(setName)(e.target.value)}
              maxLength={80}
              className={inputClass}
            />
            {errors.name && <p className="mt-1 text-sm text-red-600">{errors.name}</p>}
          </div>
          <div className="flex items-center gap-3">
            <Avatar src={profile.image} name={name || profile.name} size={56} fallbackClassName="bg-gray-200 text-gray-500" />
            <p className="text-sm text-gray-500">Por ahora se usa la foto de tu cuenta de Google</p>
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-lg font-semibold text-gray-900">Como contratista</h2>
          <div>
            <label htmlFor="profile-location" className="block text-sm font-medium text-gray-700 mb-1">
              Zona donde trabajas (opcional)
            </label>
            <MunicipalityCombobox
              id="profile-location"
              value={location}
              onChange={edited(setLocation)}
              hasError={!!errors.municipality_code}
            />
            {(errors.municipality_code || errors.department_code) && (
              <p className="mt-1 text-sm text-red-600">{errors.municipality_code || errors.department_code}</p>
            )}
          </div>

          <OficiosPicker
            taxonomy={taxonomy}
            selection={selection}
            knownCategories={knownCategories}
            knownSkills={knownSkills}
            onChange={edited(setSelection)}
            error={errors.skills || errors.categories || errors.new_skills}
          />

          <div>
            <label htmlFor="profile-bio" className="block text-sm font-medium text-gray-700 mb-1">
              Sobre mí
            </label>
            <textarea
              id="profile-bio"
              lang="es"
              spellCheck
              rows={5}
              value={bio}
              onChange={(e) => edited(setBio)(e.target.value)}
              className={inputClass}
            />
            <p className={`mt-1 text-xs text-right ${bio.length > MAX_BIO_LENGTH ? 'text-red-600' : 'text-gray-400'}`}>
              {bio.length}/{MAX_BIO_LENGTH}
            </p>
            {errors.bio && <p className="text-sm text-red-600">{errors.bio}</p>}
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-lg font-semibold text-gray-900">Contacto</h2>
          <div>
            <label htmlFor="profile-phone" className="block text-sm font-medium text-gray-700 mb-1">
              WhatsApp (opcional)
            </label>
            <input
              id="profile-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => edited(setPhone)(e.target.value)}
              placeholder="300 123 4567"
              maxLength={40}
              className={inputClass}
            />
            {errors.phone && <p className="mt-1 text-sm text-red-600">{errors.phone}</p>}
            <p className="mt-1 text-xs text-gray-500">Tu número nunca se muestra públicamente.</p>
          </div>
          <div>
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => edited(setConsent)(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600"
              />
              <span>
                Autorizo que RED comparta mi número de WhatsApp con la otra parte solo cuando haya una selección en un
                proyecto.
              </span>
            </label>
            {errors.phone_consent && <p className="mt-1 text-sm text-red-600">{errors.phone_consent}</p>}
            {consentAt && (
              <p className="mt-1 text-xs text-gray-500">
                Autorización registrada el{' '}
                {new Date(consentAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}.
              </p>
            )}
          </div>
        </section>

        {/* "Guardar" comes first in the DOM so pressing Enter in a field saves and stays. */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
          <button
            type="submit"
            disabled={saving}
            onClick={() => {
              exitAfterSave.current = true;
            }}
            className="px-5 py-2 text-sm font-medium text-blue-700 border border-blue-200 rounded-md hover:bg-blue-50 transition-colors disabled:opacity-50"
          >
            Guardar y salir
          </button>
        </div>
      </form>

      <section className={cardClass}>
        <h2 className="text-lg font-semibold text-gray-900">Cuenta</h2>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-gray-500">Correo</dt>
            <dd className="text-gray-900">{profile.email}</dd>
            <dd className="text-xs text-gray-400">Cambiar el correo aún no está disponible.</dd>
          </div>
          <div>
            <dt className="text-gray-500">Método de acceso</dt>
            <dd className="text-gray-900">{profile.has_password ? 'Correo y contraseña' : 'Google o enlace al correo'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Miembro desde</dt>
            <dd className="text-gray-900">
              {new Date(profile.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}
            </dd>
          </div>
        </dl>
        <div className="pt-3 border-t border-gray-100">
          {isAdmin ? (
            <p className="text-sm text-gray-500">
              Las cuentas de administrador no se pueden eliminar desde aquí.
            </p>
          ) : deleteSent ? (
            <p className="text-sm text-green-700">
              Te enviamos un correo a {profile.email} para confirmar. El enlace vence en 1 hora.
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
              className="px-4 py-2 text-sm font-medium text-red-600 border border-red-200 rounded-md hover:bg-red-50 transition-colors"
            >
              Eliminar mi cuenta
            </button>
          )}
        </div>
      </section>

      <Modal isOpen={deleteOpen} onClose={() => setDeleteOpen(false)} title="Eliminar mi cuenta">
        <p className="text-sm text-gray-600">
          Te enviaremos un correo con un enlace para confirmar. Al confirmar, esto es lo que pasará y no se puede
          deshacer:
        </p>
        <ul className="mt-3 list-disc pl-5 space-y-1 text-sm text-gray-700">
          {DELETION_EFFECTS.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
        {deleteError && <p className="mt-3 text-sm text-red-600">{deleteError}</p>}
        {deleteBlockers.length > 0 && (
          <ul className="mt-1 list-disc pl-5 space-y-1 text-sm text-red-600">
            {deleteBlockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteOpen(false)}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDeletionRequest}
            className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50"
          >
            {deleting ? 'Enviando...' : 'Enviarme el correo de confirmación'}
          </button>
        </div>
      </Modal>
    </>
  );
}
