import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { connectCustomDomainRequest } from '~/lib/codeslay/deploy/deploy-client';
import type { DeploymentPublicDto } from '~/lib/codeslay/deploy/deploy-schema';

interface CustomDomainPanelProps {
  deployment: DeploymentPublicDto;
}

export const CustomDomainPanel: React.FC<CustomDomainPanelProps> = ({ deployment }) => {
  const [expanded, setExpanded] = useState(Boolean(deployment.customDomain));
  const [domainInput, setDomainInput] = useState(deployment.customDomain || '');
  const [checking, setChecking] = useState(false);
  const [dnsMessage, setDnsMessage] = useState<string | null>(null);

  useEffect(() => {
    setDomainInput(deployment.customDomain || '');
  }, [deployment.customDomain]);

  const handleConnect = async (event: React.FormEvent) => {
    event.preventDefault();
    setDnsMessage(null);

    if (!domainInput.trim()) {
      setDnsMessage('Enter a domain such as app.yourdomain.com.');
      return;
    }

    setChecking(true);

    try {
      const result = await connectCustomDomainRequest(deployment.projectId, domainInput.trim());

      if (result.dns.verified) {
        toast.success(`Custom domain ${result.deployment.customDomain} verified!`);
        setDnsMessage('DNS verified! SSL certificate provisioning is enabled for this domain.');
      } else {
        setDnsMessage(
          result.dns.reason ||
            `Pending DNS: point a CNAME record from ${domainInput.trim()} to ${result.dns.cnameTarget}.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify custom domain.';
      setDnsMessage(msg);
      toast.error(msg);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="rounded-lg border"
      style={{
        backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
        borderColor: 'var(--cs-border-subtle, #E5DFD7)',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-medium"
        style={{ color: 'var(--cs-text-primary, #141615)' }}
      >
        <div className="flex items-center gap-2">
          <span className="i-ph:globe text-sm" style={{ color: 'var(--cs-brand-green, #235451)' }} />
          <span>Custom Domain</span>
          {deployment.customDomain && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={
                deployment.domainVerified
                  ? { backgroundColor: 'var(--cs-brand-green, #235451)', color: '#FFFFFF' }
                  : { backgroundColor: 'var(--cs-bg-subtle, #F2ECE4)', color: 'var(--cs-brand-accent, #EC5D3D)' }
              }
            >
              {deployment.domainVerified ? 'Verified' : 'Pending DNS'}
            </span>
          )}
        </div>
        <span className={expanded ? 'i-ph:caret-up text-xs' : 'i-ph:caret-down text-xs'} />
      </button>

      {expanded && (
        <form
          onSubmit={handleConnect}
          className="space-y-3 border-t p-3 text-xs"
          style={{ borderTopColor: 'var(--cs-border-subtle, #E5DFD7)' }}
        >
          <div
            className="rounded border p-2.5 text-[11px]"
            style={{
              backgroundColor: 'var(--cs-bg-surface, #FFFFFF)',
              borderColor: 'var(--cs-border-subtle, #E5DFD7)',
              color: 'var(--cs-text-muted, #5C5E5C)',
            }}
          >
            <p className="font-medium" style={{ color: 'var(--cs-text-primary, #141615)' }}>
              DNS Configuration
            </p>
            <p className="mt-1">
              Add a <code className="rounded bg-[#FAF6F1] px-1 py-0.5 font-mono">CNAME</code> record pointing
              your domain to <code className="rounded bg-[#FAF6F1] px-1 py-0.5 font-mono">cname.codeslay.site</code>.
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="app.yourdomain.com"
              aria-label="Custom domain"
              className="flex-1 rounded-md border px-2.5 py-1.5 text-xs outline-none"
              style={{
                backgroundColor: 'var(--cs-bg-surface, #FFFFFF)',
                borderColor: 'var(--cs-border-subtle, #E5DFD7)',
                color: 'var(--cs-text-primary, #141615)',
              }}
            />
            <button
              type="submit"
              disabled={checking}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--cs-brand-green, #235451)' }}
            >
              {checking ? 'Verifying...' : 'Verify & Connect Domain'}
            </button>
          </div>

          {dnsMessage && (
            <p className="text-[11px]" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
              {dnsMessage}
            </p>
          )}
        </form>
      )}
    </div>
  );
};
