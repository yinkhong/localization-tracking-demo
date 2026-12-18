import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MIN_WIDGET_HEIGHT, MAX_WIDGET_HEIGHT, MIN_WIDGET_SPAN, MAX_WIDGET_SPAN, widgetSpan } from './widget-layout.js';

const MOVE_THRESHOLD = 5;
const EDGE_ZONE = 64;
const MAX_SCROLL_PER_FRAME = 18;
const CARD = '[data-widget-id]';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function gridMetrics(grid) {
  const css = window.getComputedStyle(grid);
  const count = Math.max(1, Number.parseInt(css.getPropertyValue('--ws-track-count'), 10) || 1);
  const gap = Number.parseFloat(css.columnGap) || 0;
  const inset = (Number.parseFloat(css.paddingLeft) || 0) + (Number.parseFloat(css.paddingRight) || 0);
  const width = Math.max(1, grid.clientWidth - inset);
  return { count, width, stride: (width + gap) / count };
}

function movePreview(session, grid) {
  const { id, title, x, y } = session;
  const fallback = { id, title, x, y, overId: null, after: false, axis: 'y' };
  if (!grid?.isConnected) return fallback;
  const card = document.elementFromPoint(x, y)?.closest(CARD);
  if (!card || !grid.contains(card) || card.dataset.widgetId === id) return fallback;
  const rect = card.getBoundingClientRect();
  const { count, width, stride } = gridMetrics(grid);
  const rowHasAnotherCard = count > 1 && rect.width < width - stride / 2 &&
    [card.previousElementSibling, card.nextElementSibling].some(sibling =>
      sibling?.matches(CARD) && Math.abs(sibling.getBoundingClientRect().top - rect.top) < 1);
  const axis = rowHasAnotherCard ? 'x' : 'y';
  return {
    id, title, x, y, overId: card.dataset.widgetId, axis,
    after: axis === 'x' ? x >= rect.left + rect.width / 2 : y >= rect.top + rect.height / 2,
  };
}

function resizePreview(session) {
  const { id, span, x, y, startX, startY, count, stride, physicalSpan, initialHeight } = session;
  const tracks = clamp(Math.round(physicalSpan + (x - startX) / stride), count > 2 ? MIN_WIDGET_SPAN : 1, count);
  return {
    id,
    // On two-track screens, 2–3 desktop units occupy one track; 4–6 occupy both.
    // Preserve the exact saved span when only height changes, including on phones.
    span: count === 1 || tracks === physicalSpan ? span : count === 2 ? tracks * 3 : tracks,
    height: clamp(Math.round(initialHeight + y - startY), MIN_WIDGET_HEIGHT, MAX_WIDGET_HEIGHT),
  };
}

function pointAtEvent(session, event) {
  session.x = event.clientX;
  session.y = event.clientY;
  session.active ||= Math.hypot(session.x - session.startX, session.y - session.startY) >= MOVE_THRESHOLD;
}

function scrollAtEdge(session) {
  if (session.x < 0 || session.x >= window.innerWidth || session.y < 0 || session.y >= window.innerHeight) return;
  const edge = Math.min(EDGE_ZONE, window.innerHeight / 4);
  const direction = session.y < edge ? -(edge - session.y) / edge
    : session.y > window.innerHeight - edge ? (session.y - window.innerHeight + edge) / edge : 0;
  if (!direction) return;
  const delta = Math.sign(direction) * Math.max(1, Math.round(Math.abs(direction) * MAX_SCROLL_PER_FRAME));
  window.scrollBy({ top: delta, behavior: 'instant' });
}

export function useWidgetLayoutGestures({ editing, gridRef, onMove, onResize }) {
  const [moving, setMoving] = useState(null);
  const [resizing, setResizing] = useState(null);
  const sessionRef = useRef(null);
  const latest = useRef({ editing, gridRef, onMove, onResize });

  useLayoutEffect(() => {
    latest.current = { editing, gridRef, onMove, onResize };
  }, [editing, gridRef, onMove, onResize]);

  const clearSession = useCallback((clearPreview = true) => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session?.frame) window.cancelAnimationFrame(session.frame);
    if (session) {
      try {
        if (session.handle.hasPointerCapture?.(session.pointerId)) {
          session.handle.releasePointerCapture(session.pointerId);
        }
      } catch {
        // The pointer may already have been released or the handle detached.
      }
    }
    if (clearPreview) {
      setMoving(null);
      setResizing(null);
    }
  }, []);

  const cancel = useCallback(() => clearSession(), [clearSession]);

  useLayoutEffect(() => {
    if (!editing) cancel();
  }, [editing, cancel]);

  useEffect(() => {
    function dragFrame() {
      const session = sessionRef.current;
      if (!session || session.mode !== 'move' || !session.active) return;
      const grid = latest.current.gridRef.current;
      if (!latest.current.editing || !grid?.isConnected) {
        cancel();
        return;
      }
      const previousScroll = window.scrollY;
      scrollAtEdge(session);
      if (previousScroll !== window.scrollY) setMoving(movePreview(session, grid));
      session.frame = window.requestAnimationFrame(dragFrame);
    }

    function onPointerMove(event) {
      const session = sessionRef.current;
      if (!session || session.pointerId !== event.pointerId || !latest.current.editing) return;
      pointAtEvent(session, event);
      if (!session.active) return;
      if (event.cancelable) event.preventDefault();
      if (session.mode === 'move') {
        setMoving(movePreview(session, latest.current.gridRef.current));
        if (!session.frame) session.frame = window.requestAnimationFrame(dragFrame);
      } else {
        setResizing(resizePreview(session));
      }
    }

    function onPointerUp(event) {
      const session = sessionRef.current;
      if (!session || session.pointerId !== event.pointerId) return;
      pointAtEvent(session, event);
      const options = latest.current;
      const grid = options.gridRef.current;
      const preview = options.editing && grid?.isConnected && session.active
        ? session.mode === 'move' ? movePreview(session, grid) : resizePreview(session) : null;
      cancel();
      if (!preview) return;
      if (session.mode === 'move') {
        if (preview.overId) options.onMove(preview.id, preview.overId, preview.after);
      } else {
        options.onResize(preview.id, preview.span, preview.height);
      }
    }

    function onPointerCancel(event) {
      if (sessionRef.current?.pointerId === event.pointerId) cancel();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape' && sessionRef.current) {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('lostpointercapture', onPointerCancel, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', cancel);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('lostpointercapture', onPointerCancel, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', cancel);
      clearSession(false);
    };
  }, [cancel, clearSession]);

  const start = useCallback((event, widget, mode, span) => {
    if (!latest.current.editing || event.button !== 0 || event.isPrimary === false || sessionRef.current) return;
    const grid = latest.current.gridRef.current;
    const handle = event.currentTarget;
    const card = handle.closest(CARD);
    if (!grid?.contains(card) || card.dataset.widgetId !== String(widget.id)) return;
    const { clientX: x, clientY: y, pointerId } = event;
    const session = {
      mode, handle, pointerId, id: String(widget.id), title: widget.title, x, y,
      startX: x, startY: y, active: false, frame: 0,
    };
    if (mode === 'resize') {
      const { count, stride } = gridMetrics(grid);
      const saved = Number.isFinite(span) ? clamp(span, MIN_WIDGET_SPAN, MAX_WIDGET_SPAN) : widgetSpan(widget);
      Object.assign(session, {
        span: saved, count, stride, initialHeight: card.getBoundingClientRect().height,
        physicalSpan: count === 1 ? 1 : count === 2 ? (saved < 4 ? 1 : 2) : saved,
      });
    }
    sessionRef.current = session;
    try {
      handle.setPointerCapture?.(pointerId);
    } catch {
      // Window listeners still handle pointers that cannot be captured.
    }
  }, []);

  const startMove = useCallback((event, widget) => start(event, widget, 'move'), [start]);
  const startResize = useCallback((event, widget, span) => start(event, widget, 'resize', span), [start]);
  return { moving, resizing, startMove, startResize, cancel };
}
