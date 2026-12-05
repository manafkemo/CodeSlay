import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { saveAgencyProfileRequest } from '~/lib/codeslay/agency/agency-client';
import type { AgencyRow } from '~/lib/codeslay/agency/agency-schema';

interface AgencyProfileTabProps {
  agency: AgencyRow | null;
  onSaved: (agency: AgencyRow) => void;
}

const INPUT_STYLE = {
  backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
  borderColor: 'var(--cs-border-subtle, #E5DFD7)',
  color: 'var(--cs-text-primary, #141615)',
} as const;

export const AgencyProfileTab: React.FC<AgencyProfileTabProps> = ({ agency, onSaved }) => {
  const [agencyName, setAgencyName] = useState(agency?.agencyName || '');
  const [slug, setSlug] = useState(agency?.slug || '');
  const [logoUrl, setLogoUrl] = useState(agency?.logoUrl || '');
  const [supportEmail, setSupportEmail] = useState(agency?.supportEmail || '');
  const [customPortalDomain, setCustomPortalDomain] = useState(agency?.customPortalDomain || '');
  const [brandColor, setBrandColor] = useState(agency?.brandColor || '#235451');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAgencyName(agency?.agencyName || '');
    setSlug(agency?.slug || '');
    setLogoUrl(agency?.logoUrl || '');
    setSupportEmail(agency?.supportEmail || '');
    setCustomPortalDomain(agency?.customPortalDomain || '');
    setBrandColor(agency?.brandColor || '#235451');
  }, [agency]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await saveAgencyProfileRequest({
        agencyName,
        slug: slug.trim() || undefined,
        logoUrl: logoUrl.trim() || null,
        supportEmail: supportEmail.trim() || null,
        customPortalDomain: customPortalDomain.trim() || null,
        brandColor: brandColor.trim() || null,
      });
      onSaved(updated);
      toast.success('Agency branding profile saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save agency profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>Agency Name *</label>
          <input
            type="text"
            required
            value={agencyName}
            onChange={(e) => setAgencyName(e.target.value)}
            placeholder="Acme Digital Studio"
            aria-label="Agency Name"
            className="w-full rounded-md border px-2.5 py-1.5 outline-none"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label className="mb-1 block font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>Portal Slug</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="acme-studio"
            aria-label="Portal Slug"
            className="w-full rounded-md border px-2.5 py-1.5 outline-none"
            style={INPUT_STYLE}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>Logo URL</label>
          <input
            type="text"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
            placeholder="https://acme.com/logo.png"
            aria-label="Logo URL"
            className="w-full rounded-md border px-2.5 py-1.5 outline-none"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label className="mb-1 block font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>Support Email</label>
          <input
            type="email"
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            placeholder="support@acme.com"
            aria-label="Support Email"
            className="w-full rounded-md border px-2.5 py-1.5 outline-none"
            style={INPUT_STYLE}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
            Custom Portal Domain (optional)
          </label>
          <input
            type="text"
            value={customPortalDomain}
            onChange={(e) => setCustomPortalDomain(e.target.value)}
            placeholder="portal.acme.com"
            aria-label="Custom Portal Domain"
            className="w-full rounded-md border px-2.5 py-1.5 outline-none"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label className="mb-1 block font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>Portal Brand Color</label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#235451'}
              onChange={(e) => setBrandColor(e.target.value)}
              aria-label="Portal Brand Color Picker"
              className="h-8 w-10 cursor-pointer rounded border p-0.5"
              style={INPUT_STYLE}
            />
            <input
              type="text"
              value={brandColor}
              onChange={(e) => setBrandColor(e.target.value)}
              placeholder="#235451"
              aria-label="Portal Brand Color"
              className="flex-1 rounded-md border px-2.5 py-1.5 font-mono outline-none"
              style={INPUT_STYLE}
            />
          </div>
        </div>
      </div>

      {error && <div className="rounded bg-red-50 px-3 py-2 text-red-700">{error}</div>}

      <div className="flex justify-end pt-1">
        <button type="submit" disabled={saving} className="cs-cta-button rounded-md px-3.5 py-1.5 font-medium disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Branding'}
        </button>
      </div>
    </form>
  );
};
