import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ElementInfo } from './Inspector';
import { InspectorPanel } from './InspectorPanel';

const baseRect = { x: 0, y: 0, width: 100, height: 40, top: 0, left: 0 };

describe('InspectorPanel', () => {
  it('displays element oid, allows text edits and Tailwind quick controls', () => {
    const onTailwindChange = vi.fn();
    const onTextChange = vi.fn();

    const element: ElementInfo = {
      oid: 'src/App.tsx:12:7',
      displayText: '<button class="px-4 py-2">Click</button>',
      tagName: 'BUTTON',
      className: 'px-4 py-2 bg-slate-900 rounded-md',
      id: '',
      innerText: 'Click',
      textContent: 'Click',
      styles: { color: '#ffffff', 'background-color': '#0f172a' },
      hasChildElements: false,
      rect: baseRect,
    };

    render(
      <InspectorPanel
        selectedElement={element}
        pendingCount={2}
        onTailwindChange={onTailwindChange}
        onTextChange={onTextChange}
        onSrcChange={vi.fn()}
        onResetElement={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('src/App.tsx:12:7')).toBeInTheDocument();
    expect(screen.getByText('Queue 2/5')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Element text content'), { target: { value: 'Save' } });
    expect(onTextChange).toHaveBeenCalledWith('Save');

    fireEvent.change(screen.getByLabelText('Tailwind padding'), { target: { value: 'p-6' } });
    expect(onTailwindChange).toHaveBeenCalledWith('padding', 'p-6');

    fireEvent.change(screen.getByLabelText('Tailwind font size'), { target: { value: 'text-xl' } });
    expect(onTailwindChange).toHaveBeenCalledWith('fontSize', 'text-xl');

    fireEvent.change(screen.getByLabelText('Tailwind border radius'), { target: { value: 'rounded-xl' } });
    expect(onTailwindChange).toHaveBeenCalledWith('borderRadius', 'rounded-xl');
  });

  it('shows the image swapper for img elements and updates src', () => {
    const onSrcChange = vi.fn();

    const imgElement: ElementInfo = {
      oid: 'src/Hero.tsx:8:5',
      displayText: '<img src="/old.png">',
      tagName: 'IMG',
      className: 'w-24 h-24 rounded-lg',
      id: 'hero-img',
      innerText: '',
      textContent: '',
      src: '/old.png',
      styles: {},
      hasChildElements: false,
      rect: baseRect,
    };

    render(
      <InspectorPanel
        selectedElement={imgElement}
        pendingCount={0}
        onTailwindChange={vi.fn()}
        onTextChange={vi.fn()}
        onSrcChange={onSrcChange}
        onResetElement={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const srcInput = screen.getByLabelText('Image source URL');
    expect(srcInput).toHaveValue('/old.png');

    fireEvent.change(srcInput, { target: { value: 'https://example.com/new.png' } });
    expect(onSrcChange).toHaveBeenCalledWith('https://example.com/new.png');
  });
});
