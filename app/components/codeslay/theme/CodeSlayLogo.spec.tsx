// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CodeSlayIcon } from './CodeSlayIcon';
import { CodeSlayLogo } from './CodeSlayLogo';

describe('CodeSlay Brand SVG Components', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders CodeSlayIcon using CSS color tokens without distorting viewBox proportions', () => {
    const { container } = render(<CodeSlayIcon size={28} />);
    const svg = container.querySelector('svg');

    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('viewBox')).toBe('350 450 1100 900');

    const paths = svg?.querySelectorAll('path') || [];
    expect(paths).toHaveLength(3);
    expect(paths[0].getAttribute('fill')).toContain('--cs-text-primary');
    expect(paths[1].getAttribute('fill')).toContain('--cs-brand-accent');
  });

  it('renders CodeSlayLogo full wordmark with CSS variables', () => {
    render(<CodeSlayLogo height={28} />);
    const logo = screen.getByRole('img', { name: 'CodeSlay' });

    expect(logo.getAttribute('viewBox')).toBe('24 44 966 232');
    expect(logo.querySelectorAll('path').length).toBe(12);
  });
});
