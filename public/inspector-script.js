(function () {
  let isInspectorActive = false;
  let inspectorStyle = null;
  let hoverOverlay = null;
  let hoverLabel = null;
  let selectOverlay = null;
  let selectLabel = null;
  let hoveredElement = null;
  let selectedElement = null;
  let hoverRafId = null;
  let syncRafId = null;
  let pendingHoverTarget = null;
  let lastReportedHoverTarget = null;

  // Track original state per DOM element (keyed by Element) so queued edits can be reverted individually
  const elementSnapshots = new WeakMap();

  function ensureOverlays() {
    if (!inspectorStyle) {
      inspectorStyle = document.createElement('style');
      inspectorStyle.setAttribute('data-cs-inspector', 'true');
      inspectorStyle.textContent = `
        .cs-visual-edit-active,
        .cs-visual-edit-active * {
          cursor: crosshair !important;
        }
        [data-cs-inline-editing="true"] {
          cursor: text !important;
          outline: none !important;
        }
      `;
      document.head.appendChild(inspectorStyle);
    }

    if (!hoverOverlay) {
      hoverOverlay = document.createElement('div');
      hoverOverlay.setAttribute('data-cs-inspector', 'true');
      Object.assign(hoverOverlay.style, {
        position: 'fixed',
        pointerEvents: 'none',
        zIndex: '2147483646',
        border: '2px solid #3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.08)',
        borderRadius: '2px',
        boxSizing: 'border-box',
        display: 'none',
        transition: 'top 40ms ease, left 40ms ease, width 40ms ease, height 40ms ease',
      });

      hoverLabel = document.createElement('span');
      Object.assign(hoverLabel.style, {
        position: 'absolute',
        top: '-20px',
        left: '-2px',
        backgroundColor: '#3b82f6',
        color: '#ffffff',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: '10px',
        fontWeight: '700',
        lineHeight: '14px',
        padding: '2px 6px',
        borderRadius: '3px 3px 0 0',
        whiteSpace: 'nowrap',
        letterSpacing: '0.02em',
        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
      });
      hoverOverlay.appendChild(hoverLabel);
      document.documentElement.appendChild(hoverOverlay);
    }

    if (!selectOverlay) {
      selectOverlay = document.createElement('div');
      selectOverlay.setAttribute('data-cs-inspector', 'true');
      Object.assign(selectOverlay.style, {
        position: 'fixed',
        pointerEvents: 'none',
        zIndex: '2147483647',
        border: '2px solid #3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.05)',
        boxShadow: '0 0 0 1px rgba(15, 23, 42, 0.45)',
        borderRadius: '2px',
        boxSizing: 'border-box',
        display: 'none',
      });

      selectLabel = document.createElement('span');
      Object.assign(selectLabel.style, {
        position: 'absolute',
        top: '-20px',
        left: '-2px',
        backgroundColor: '#3b82f6',
        color: '#ffffff',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: '10px',
        fontWeight: '700',
        lineHeight: '14px',
        padding: '2px 6px',
        borderRadius: '3px 3px 0 0',
        whiteSpace: 'nowrap',
        letterSpacing: '0.02em',
        boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
      });
      selectOverlay.appendChild(selectLabel);
      document.documentElement.appendChild(selectOverlay);
    }
  }

  function removeOverlays() {
    if (hoverOverlay) {
      hoverOverlay.remove();
      hoverOverlay = null;
      hoverLabel = null;
    }

    if (selectOverlay) {
      selectOverlay.remove();
      selectOverlay = null;
      selectLabel = null;
    }

    if (inspectorStyle) {
      inspectorStyle.remove();
      inspectorStyle = null;
    }
  }

  function positionOverlay(overlay, label, element, suffix) {
    if (!overlay || !label) return;

    if (!element || !element.isConnected) {
      overlay.style.display = 'none';
      return;
    }

    const rect = element.getBoundingClientRect();

    if (rect.width === 0 && rect.height === 0) {
      overlay.style.display = 'none';
      return;
    }

    const labelTop = rect.top < 22 ? `${rect.height + 2}px` : '-20px';
    label.style.top = labelTop;
    label.textContent = suffix ? `${element.tagName.toLowerCase()} · ${suffix}` : element.tagName.toLowerCase();

    overlay.style.display = 'block';
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
  }

  function syncOverlayPositions() {
    if (!isInspectorActive) return;

    if (hoveredElement && hoveredElement !== selectedElement) {
      positionOverlay(hoverOverlay, hoverLabel, hoveredElement);
    } else if (hoverOverlay) {
      hoverOverlay.style.display = 'none';
    }

    if (selectedElement) {
      const oid = getElementOid(selectedElement);
      const shortFile = oid ? oid.split(':')[0].split('/').pop() : '';
      positionOverlay(selectOverlay, selectLabel, selectedElement, shortFile);
    } else if (selectOverlay) {
      selectOverlay.style.display = 'none';
    }
  }

  function getElementOid(element) {
    if (!element) return '';

    const direct = element.getAttribute('data-cs-oid');

    if (direct) return direct;

    const closest = element.closest?.('[data-cs-oid]');
    return closest ? closest.getAttribute('data-cs-oid') || '' : '';
  }

  function getElementClassName(element) {
    if (!element.className) return '';

    if (typeof element.className === 'string') {
      return element.className;
    } else if (element.className.baseVal !== undefined) {
      return element.className.baseVal;
    } else {
      return element.className.toString();
    }
  }

  function setElementClassName(element, value) {
    if (!element) return;

    if (typeof element.className === 'string') {
      element.className = value;
    } else if (element.className && element.className.baseVal !== undefined) {
      element.setAttribute('class', value);
    }
  }

  function getRelevantStyles(element) {
    const computedStyles = window.getComputedStyle(element);
    const relevantProps = [
      'display',
      'position',
      'width',
      'height',
      'margin',
      'margin-top',
      'margin-right',
      'margin-bottom',
      'margin-left',
      'padding',
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'border',
      'border-radius',
      'background',
      'background-color',
      'color',
      'font-size',
      'font-family',
      'font-weight',
      'text-align',
      'flex-direction',
      'justify-content',
      'align-items',
    ];

    const styles = {};
    relevantProps.forEach((prop) => {
      const value = computedStyles.getPropertyValue(prop);
      if (value) styles[prop] = value;
    });

    return styles;
  }

  function createReadableSelector(element) {
    let selector = element.tagName.toLowerCase();

    if (element.id) {
      selector += `#${element.id}`;
    }

    const className = getElementClassName(element);

    if (className.trim()) {
      const classes = className.trim().split(/\s+/).slice(0, 3);
      selector += `.${classes.join('.')}`;
    }

    return selector;
  }

  function createElementDisplayText(element) {
    const tagName = element.tagName.toLowerCase();
    let displayText = `<${tagName}`;

    if (element.id) {
      displayText += ` id="${element.id}"`;
    }

    const className = getElementClassName(element);

    if (className.trim()) {
      const classes = className.trim().split(/\s+/);
      const displayClasses = classes.length > 3 ? classes.slice(0, 3).join(' ') + '...' : classes.join(' ');
      displayText += ` class="${displayClasses}"`;
    }

    const importantAttrs = ['type', 'name', 'href', 'src', 'alt', 'title'];
    importantAttrs.forEach((attr) => {
      const value = element.getAttribute(attr);
      if (value) {
        const truncatedValue = value.length > 30 ? value.substring(0, 30) + '...' : value;
        displayText += ` ${attr}="${truncatedValue}"`;
      }
    });

    displayText += '>';

    const textElements = ['span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'button', 'a', 'label'];
    if (textElements.includes(tagName) && element.textContent) {
      const textPreview = element.textContent.trim().substring(0, 50);
      if (textPreview) {
        displayText += textPreview.length < element.textContent.trim().length ? textPreview + '...' : textPreview;
      }
    }

    displayText += `</${tagName}>`;

    return displayText;
  }

  function getElementSrc(element) {
    if (!element || element.tagName !== 'IMG') {
      return undefined;
    }

    return element.getAttribute('src') || element.currentSrc || '';
  }

  function captureSnapshot(element) {
    if (!element || elementSnapshots.has(element)) return;

    elementSnapshots.set(element, {
      innerText: element.innerText ?? '',
      innerHTML: element.innerHTML,
      className: getElementClassName(element),
      src: getElementSrc(element),
      styleAttr: element.getAttribute('style'),
    });
  }

  function createElementInfo(element) {
    const rect = element.getBoundingClientRect();
    const oid = getElementOid(element);
    const innerText = element.innerText ?? element.textContent ?? '';

    return {
      oid,
      tagName: element.tagName,
      className: getElementClassName(element),
      id: element.id || '',
      innerText,
      textContent: element.textContent?.slice(0, 500) || '',
      src: getElementSrc(element),
      styles: getRelevantStyles(element),
      inlineStyles: Object.fromEntries(
        [
          'color',
          'background-color',
          'font-size',
          'font-weight',
          'text-align',
          'padding',
          'margin',
          'border-radius',
          'width',
          'height',
        ].map((property) => [property, element.style.getPropertyValue(property)]),
      ),
      inlineStylePriorities: Object.fromEntries(
        [
          'color',
          'background-color',
          'font-size',
          'font-weight',
          'text-align',
          'padding',
          'margin',
          'border-radius',
          'width',
          'height',
        ].map((property) => [property, element.style.getPropertyPriority(property)]),
      ),
      hasChildElements: element.children.length > 0,
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        top: rect.top,
        left: rect.left,
      },
      selector: createReadableSelector(element),
      displayText: createElementDisplayText(element),
      elementPath: getElementPath(element),
    };
  }

  function getElementPath(element) {
    const path = [];
    let current = element;

    while (current && current !== document.body && current !== document.documentElement) {
      let pathSegment = current.tagName.toLowerCase();

      if (current.id) {
        pathSegment += `#${current.id}`;
      } else {
        const className = getElementClassName(current);
        if (className.trim()) {
          const firstClass = className.trim().split(/\s+/)[0];
          pathSegment += `.${firstClass}`;
        }
      }

      path.unshift(pathSegment);
      current = current.parentElement;

      if (path.length >= 5) break;
    }

    return path.join(' > ');
  }

  function isInspectorNode(node) {
    return Boolean(node?.closest?.('[data-cs-inspector="true"]'));
  }

  function disableInlineEditing(element) {
    if (!element) return;

    if (element.getAttribute('data-cs-inline-editing') === 'true') {
      element.removeAttribute('contenteditable');
      element.removeAttribute('data-cs-inline-editing');
    }
  }

  function handleInlineInput() {
    if (!selectedElement?.isConnected) return;

    syncOverlayPositions();
    window.parent.postMessage(
      {
        type: 'INSPECTOR_INLINE_TEXT',
        oid: getElementOid(selectedElement),
        innerText: selectedElement.innerText ?? selectedElement.textContent ?? '',
      },
      '*',
    );
  }

  function scheduleOverlaySync() {
    if (!isInspectorActive || syncRafId !== null) return;

    syncRafId = window.requestAnimationFrame(function () {
      syncRafId = null;
      syncOverlayPositions();
    });
  }

  function createLightweightHoverInfo(element) {
    const rect = element.getBoundingClientRect();

    return {
      oid: getElementOid(element),
      tagName: element.tagName,
      className: getElementClassName(element),
      id: element.id || '',
      selector: createReadableSelector(element),
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        top: rect.top,
        left: rect.left,
      },
    };
  }

  function flushHoverFrame() {
    hoverRafId = null;

    if (!isInspectorActive) return;

    const target = pendingHoverTarget;

    if (!target || target === document.body || target === document.documentElement || isInspectorNode(target)) {
      return;
    }

    if (target === lastReportedHoverTarget) {
      return;
    }

    lastReportedHoverTarget = target;
    hoveredElement = target;

    if (target === selectedElement) {
      if (hoverOverlay) hoverOverlay.style.display = 'none';
    } else {
      positionOverlay(hoverOverlay, hoverLabel, target);
    }

    window.parent.postMessage(
      {
        type: 'INSPECTOR_HOVER',
        elementInfo: createLightweightHoverInfo(target),
      },
      '*',
    );
  }

  function handleMouseMove(e) {
    if (!isInspectorActive) return;

    pendingHoverTarget = e.target;

    if (hoverRafId === null) {
      hoverRafId = window.requestAnimationFrame(flushHoverFrame);
    }
  }

  function handleClick(e) {
    if (!isInspectorActive) return;

    const target = e.target;

    if (!target || target === document.body || target === document.documentElement || isInspectorNode(target)) {
      return;
    }

    // Allow typing inside an inline-editable selected element without re-triggering click selection
    if (target === selectedElement && target.getAttribute('data-cs-inline-editing') === 'true') {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    if (selectedElement && selectedElement !== target) {
      disableInlineEditing(selectedElement);
      selectedElement.removeEventListener('input', handleInlineInput);
    }

    captureSnapshot(target);
    selectedElement = target;

    if (hoverOverlay) {
      hoverOverlay.style.display = 'none';
    }

    const elementInfo = createElementInfo(target);
    syncOverlayPositions();

    window.parent.postMessage(
      {
        type: 'INSPECTOR_CLICK',
        elementInfo,
      },
      '*',
    );
  }

  function handleDoubleClick(e) {
    if (!isInspectorActive) return;

    const target = e.target;

    if (!target || target !== selectedElement || target.children.length > 0 || target.tagName === 'IMG') {
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    captureSnapshot(target);
    target.setAttribute('contenteditable', 'true');
    target.setAttribute('data-cs-inline-editing', 'true');
    target.addEventListener('input', handleInlineInput);
    target.focus();
  }

  function findElementByOid(oid) {
    if (!oid) return null;

    if (selectedElement?.isConnected && getElementOid(selectedElement) === oid) {
      return selectedElement;
    }

    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(oid) : oid.replace(/"/g, '\\"');
    return document.querySelector(`[data-cs-oid="${escaped}"]`);
  }

  function handleEditMessage(message) {
    const target = (message.oid ? findElementByOid(message.oid) : null) || selectedElement;

    if (!target?.isConnected && message.type !== 'INSPECTOR_DESELECT') {
      return;
    }

    if (message.type === 'INSPECTOR_EDIT_STYLE' && typeof message.property === 'string' && typeof message.value === 'string') {
      captureSnapshot(target);

      if (message.value === '') {
        target.style.removeProperty(message.property);
      } else {
        target.style.setProperty(message.property, message.value);
      }

      syncOverlayPositions();
    } else if (message.type === 'INSPECTOR_EDIT_CLASS' && typeof message.className === 'string') {
      captureSnapshot(target);
      setElementClassName(target, message.className);
      syncOverlayPositions();
    } else if (message.type === 'INSPECTOR_EDIT_TEXT' && typeof message.value === 'string') {
      captureSnapshot(target);
      target.textContent = message.value;
      syncOverlayPositions();
    } else if (message.type === 'INSPECTOR_EDIT_SRC' && typeof message.src === 'string') {
      captureSnapshot(target);

      if (target.tagName === 'IMG') {
        target.setAttribute('src', message.src);
      }

      syncOverlayPositions();
    } else if (message.type === 'INSPECTOR_REVERT_ELEMENT') {
      const snapshot = elementSnapshots.get(target);

      if (snapshot) {
        if (typeof message.field === 'string') {
          if (message.field === 'text') {
            target.innerHTML = snapshot.innerHTML;
          } else if (message.field === 'className') {
            setElementClassName(target, snapshot.className);
          } else if (message.field === 'src' && target.tagName === 'IMG') {
            if (snapshot.src !== undefined) {
              target.setAttribute('src', snapshot.src);
            } else {
              target.removeAttribute('src');
            }
          } else if (message.field === 'style') {
            if (snapshot.styleAttr !== null) {
              target.setAttribute('style', snapshot.styleAttr);
            } else {
              target.removeAttribute('style');
            }
          }
        } else {
          target.innerHTML = snapshot.innerHTML;
          setElementClassName(target, snapshot.className);

          if (target.tagName === 'IMG' && snapshot.src !== undefined) {
            target.setAttribute('src', snapshot.src);
          }

          if (snapshot.styleAttr !== null) {
            target.setAttribute('style', snapshot.styleAttr);
          } else {
            target.removeAttribute('style');
          }
        }
      }

      syncOverlayPositions();
    } else if (message.type === 'INSPECTOR_RESET') {
      const snapshot = elementSnapshots.get(target);

      if (snapshot) {
        target.innerHTML = snapshot.innerHTML;
        setElementClassName(target, snapshot.className);

        if (target.tagName === 'IMG' && snapshot.src !== undefined) {
          target.setAttribute('src', snapshot.src);
        }

        if (snapshot.styleAttr !== null) {
          target.setAttribute('style', snapshot.styleAttr);
        } else {
          target.removeAttribute('style');
        }
      }

      syncOverlayPositions();
    } else if (message.type === 'INSPECTOR_DESELECT') {
      if (selectedElement) {
        disableInlineEditing(selectedElement);
        selectedElement.removeEventListener('input', handleInlineInput);
      }

      selectedElement = null;

      if (selectOverlay) {
        selectOverlay.style.display = 'none';
      }
    }
  }

  function handleMouseLeave() {
    if (!isInspectorActive) return;

    if (hoverRafId !== null) {
      window.cancelAnimationFrame(hoverRafId);
      hoverRafId = null;
    }

    pendingHoverTarget = null;
    lastReportedHoverTarget = null;
    hoveredElement = null;

    if (hoverOverlay) {
      hoverOverlay.style.display = 'none';
    }

    window.parent.postMessage({ type: 'INSPECTOR_LEAVE' }, '*');
  }

  function setInspectorActive(active) {
    const nextActive = Boolean(active);

    if (nextActive === isInspectorActive) {
      return;
    }

    isInspectorActive = nextActive;

    if (isInspectorActive) {
      ensureOverlays();
      document.body.classList.add('cs-visual-edit-active');

      document.addEventListener('mousemove', handleMouseMove, { capture: true, passive: true });
      document.addEventListener('click', handleClick, true);
      document.addEventListener('dblclick', handleDoubleClick, true);
      document.addEventListener('mouseleave', handleMouseLeave, true);
      window.addEventListener('scroll', scheduleOverlaySync, { capture: true, passive: true });
      window.addEventListener('resize', scheduleOverlaySync, { capture: true, passive: true });
      syncOverlayPositions();
    } else {
      document.body.classList.remove('cs-visual-edit-active');

      if (hoverRafId !== null) {
        window.cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
      }

      if (syncRafId !== null) {
        window.cancelAnimationFrame(syncRafId);
        syncRafId = null;
      }

      pendingHoverTarget = null;
      lastReportedHoverTarget = null;
      hoveredElement = null;

      if (selectedElement) {
        disableInlineEditing(selectedElement);
        selectedElement.removeEventListener('input', handleInlineInput);
        selectedElement = null;
      }

      document.removeEventListener('mousemove', handleMouseMove, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('dblclick', handleDoubleClick, true);
      document.removeEventListener('mouseleave', handleMouseLeave, true);
      window.removeEventListener('scroll', scheduleOverlaySync, true);
      window.removeEventListener('resize', scheduleOverlaySync, true);
      removeOverlays();
    }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;

    if (event.data.type === 'INSPECTOR_ACTIVATE') {
      setInspectorActive(event.data.active);
    } else if (
      event.data.type === 'INSPECTOR_EDIT_STYLE' ||
      event.data.type === 'INSPECTOR_EDIT_CLASS' ||
      event.data.type === 'INSPECTOR_EDIT_TEXT' ||
      event.data.type === 'INSPECTOR_EDIT_SRC' ||
      event.data.type === 'INSPECTOR_REVERT_ELEMENT' ||
      event.data.type === 'INSPECTOR_RESET' ||
      event.data.type === 'INSPECTOR_DESELECT'
    ) {
      handleEditMessage(event.data);
    }
  });

  window.parent.postMessage({ type: 'INSPECTOR_READY' }, '*');
})();
