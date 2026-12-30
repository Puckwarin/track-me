// Shared accessible Drag & Drop + Touch/Pointer sorting helper
// Used uniformly across Home widgets, Bottom Nav, More Menu, Home Shortcuts, and Desktop Submenu ordering.

function normalizeFixedSet(fixedIds) {
  if (!fixedIds) return null;
  return fixedIds instanceof Set ? fixedIds : new Set(Array.isArray(fixedIds) ? fixedIds : []);
}

export function reorderIdList(order, fromId, toId, options = {}) {
  if (!Array.isArray(order) || !fromId || !toId || fromId === toId) return null;
  const deduped = [];
  const seen = new Set();
  for (const id of order) {
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    seen.add(id);
    deduped.push(id);
  }
  const fixed = normalizeFixedSet(options?.fixedIds);
  if (fixed && (fixed.has(fromId) || fixed.has(toId))) return deduped;
  const fromIdx = deduped.indexOf(fromId);
  const toIdx = deduped.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return null;
  const next = [...deduped];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveIdByDirection(order, id, direction, options = {}) {
  if (!Array.isArray(order) || !id) return null;
  const step = Number(direction);
  if (!Number.isFinite(step) || step === 0) return null;
  const fixed = normalizeFixedSet(options?.fixedIds);
  if (fixed?.has(id)) return [...order];
  const fromIdx = order.indexOf(id);
  const toIdx = fromIdx + (step > 0 ? 1 : -1);
  if (fromIdx < 0 || toIdx < 0 || toIdx >= order.length) return null;
  if (fixed?.has(order[toIdx])) return [...order];
  const next = [...order];
  [next[fromIdx], next[toIdx]] = [next[toIdx], next[fromIdx]];
  return next;
}

export function bindSortableList({
  container,
  rowSelector,
  idAttr,
  handleSelector = '[data-drag-handle]',
  listKey = '',
  getLabel = () => '',
  isFixed = () => false,
  onReorder
} = {}) {
  if (!container || typeof onReorder !== 'function') return () => {};
  let draggingId = null;
  let pointerDrag = null;
  let disposed = false;

  const rowIdOf = row => (row ? (row.getAttribute?.(idAttr) ?? row.dataset?.[idAttr] ?? null) : null);

  const belongsToList = row => {
    if (!row) return false;
    if (!container.contains(row)) return false;
    if (!listKey) return true;
    return row.getAttribute?.('data-drag-list') === listKey || row.dataset?.dragList === listKey;
  };

  const clearDragStyles = () => {
    container.querySelectorAll(`${rowSelector}.is-dragging, ${rowSelector}.is-drop-target`).forEach(el => {
      el.classList.remove('is-dragging', 'is-drop-target');
    });
  };

  const onDragStart = event => {
    const handle = event.target?.closest?.(handleSelector);
    const row = handle?.closest?.(rowSelector);
    if (!handle || !belongsToList(row)) {
      if (event.target?.closest?.(rowSelector)) {
        // Guard against initiating drag from checkboxes/text outside handle
        const outerRow = event.target.closest(rowSelector);
        if (belongsToList(outerRow) && !handle) event.preventDefault();
      }
      return;
    }
    const id = rowIdOf(row);
    if (!id || isFixed(id)) {
      event.preventDefault();
      return;
    }
    draggingId = id;
    row.classList.add('is-dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', `${listKey}:${id}`);
      event.dataTransfer.setDragImage?.(row, 20, 20);
    }
  };

  const onDragOver = event => {
    if (!draggingId) return;
    const row = event.target?.closest?.(rowSelector);
    if (!belongsToList(row)) return;
    const targetId = rowIdOf(row);
    if (!targetId || isFixed(targetId)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    container.querySelectorAll(`${rowSelector}.is-drop-target`).forEach(el => {
      if (el !== row) el.classList.remove('is-drop-target');
    });
    if (targetId !== draggingId) row.classList.add('is-drop-target');
  };

  const onDragLeave = event => {
    const row = event.target?.closest?.(rowSelector);
    if (belongsToList(row) && !row.contains(event.relatedTarget)) {
      row.classList.remove('is-drop-target');
    }
  };

  const onDrop = event => {
    const row = event.target?.closest?.(rowSelector);
    if (!belongsToList(row) || !draggingId) return;
    event.preventDefault();
    const fromId = draggingId;
    const toId = rowIdOf(row);
    draggingId = null;
    clearDragStyles();
    if (fromId && toId && fromId !== toId && !isFixed(toId)) {
      onReorder(fromId, toId, listKey);
    }
  };

  const onDragEnd = () => {
    draggingId = null;
    clearDragStyles();
  };

  const onPointerDown = event => {
    if (disposed || event.pointerType === 'mouse') return;
    const handle = event.target?.closest?.(handleSelector);
    const row = handle?.closest?.(rowSelector);
    if (!handle || !belongsToList(row)) return;
    const id = rowIdOf(row);
    if (!id || isFixed(id)) return;
    event.preventDefault();

    const ghost = document.createElement('div');
    ghost.className = 'tm-drag-ghost';
    ghost.textContent = String(getLabel(id, row) || id);
    ghost.style.left = `${event.clientX}px`;
    ghost.style.top = `${event.clientY}px`;
    document.body.appendChild(ghost);
    row.classList.add('is-dragging');
    pointerDrag = { id, ghost, pointerId: event.pointerId, targetId: null };
    handle.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = event => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) return;
    pointerDrag.ghost.style.left = `${event.clientX}px`;
    pointerDrag.ghost.style.top = `${event.clientY}px`;
    const hitRow = document.elementsFromPoint?.(event.clientX, event.clientY)
      ?.map(el => el.closest?.(rowSelector))
      ?.find(row => belongsToList(row)) || null;
    container.querySelectorAll(`${rowSelector}.is-drop-target`).forEach(el => {
      if (el !== hitRow) el.classList.remove('is-drop-target');
    });
    const hitId = rowIdOf(hitRow);
    if (hitRow && hitId && hitId !== pointerDrag.id && !isFixed(hitId)) {
      hitRow.classList.add('is-drop-target');
      pointerDrag.targetId = hitId;
    } else {
      pointerDrag.targetId = null;
    }
  };

  const finishPointerDrag = event => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) return;
    const { id, ghost, targetId } = pointerDrag;
    pointerDrag = null;
    ghost.remove();
    clearDragStyles();
    if (targetId && targetId !== id && !isFixed(targetId)) {
      onReorder(id, targetId, listKey);
    }
  };

  container.addEventListener('dragstart', onDragStart);
  container.addEventListener('dragover', onDragOver);
  container.addEventListener('dragleave', onDragLeave);
  container.addEventListener('drop', onDrop);
  container.addEventListener('dragend', onDragEnd);
  container.addEventListener('pointerdown', onPointerDown);
  window?.addEventListener?.('pointermove', onPointerMove);
  window?.addEventListener?.('pointerup', finishPointerDrag);
  window?.addEventListener?.('pointercancel', finishPointerDrag);

  return () => {
    disposed = true;
    pointerDrag?.ghost?.remove?.();
    pointerDrag = null;
    draggingId = null;
    clearDragStyles();
    container.removeEventListener('dragstart', onDragStart);
    container.removeEventListener('dragover', onDragOver);
    container.removeEventListener('dragleave', onDragLeave);
    container.removeEventListener('drop', onDrop);
    container.removeEventListener('dragend', onDragEnd);
    container.removeEventListener('pointerdown', onPointerDown);
    window?.removeEventListener?.('pointermove', onPointerMove);
    window?.removeEventListener?.('pointerup', finishPointerDrag);
    window?.removeEventListener?.('pointercancel', finishPointerDrag);
  };
}
