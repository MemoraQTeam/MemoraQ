import { html, createPortal, useEffect, useRef, useState } from '../../../libs/react.js';
import { AnimatePresence, motion } from '../../../libs/motion.js';
import {
  CSS,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  SortableContext,
  TouchSensor,
  arrayMove,
  closestCenter,
  restrictToVerticalAxis,
  restrictToWindowEdges,
  sortableKeyboardCoordinates,
  useSensor,
  useSensors,
  useSortable,
  verticalListSortingStrategy,
} from '../../../libs/dnd-kit.js';
import { haptic } from '../../utils/utils.js';

/**
 * Touch drags start only on an item's handle (`[data-drag-handle]`): pressing and holding the
 * rest of the row opens its menu or, dragging, selects several rows.
 */
class HandleTouchSensor extends TouchSensor {}
HandleTouchSensor.activators = [
  {
    eventName: 'onTouchStart',
    handler: (event, options) =>
      event.nativeEvent.target instanceof Element && !!event.nativeEvent.target.closest('[data-drag-handle]')
        ? TouchSensor.activators[0].handler(event, options)
        : false,
  },
];

const dropAnimation = {
  duration: 260,
  easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.15)',
  sideEffects: ({ active }) => {
    active.node.style.opacity = '0';
    return () => {
      active.node.style.opacity = '';
    };
  },
};

function SortableItem({ id, children, disabled }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return html`
    <div
      ref=${setNodeRef}
      ...${attributes}
      ...${listeners}
      style=${{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
        WebkitTouchCallout: 'none',
      }}
      className="sortable-item"
    >
      ${children}
    </div>
  `;
}

/**
 * Reorderable vertical list (mouse, the handle on touch screens, keyboard) with enter/exit
 * animations and a lifted "card" while dragging.
 * @template {{ id: string }} T
 * @param {object} props
 * @param {T[]} props.items
 * @param {(item: T, toIndex: number, list: T[]) => void} props.onMove
 * @param {(item: T, index: number) => any} props.renderItem
 * @param {(item: T, index: number) => any} [props.renderOverlay]
 * @param {boolean} [props.disabled]
 * @param {(item: T, at: { clientX: number, clientY: number, pointerType: string }) => void} [props.onHold]
 *   a finger held on an item's handle and lifted without moving it (opens its context menu)
 */
export function SortableList({ items, onMove, renderItem, renderOverlay, disabled, onHold }) {
  const [local, setLocal] = useState(items);
  const [activeId, setActiveId] = useState(null);
  const justDragged = useRef(0);
  const touchStart = useRef(null);

  useEffect(() => {
    if (!activeId) setLocal(items);
  }, [items, activeId]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(HandleTouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragStart = (e) => {
    setActiveId(String(e.active.id));
    haptic(12);
    const ev = e.activatorEvent;
    const pt = ev?.type?.startsWith('touch') ? (ev.touches?.[0] ?? ev.changedTouches?.[0]) : null;
    touchStart.current = pt ? { clientX: pt.clientX, clientY: pt.clientY, pointerType: 'touch' } : null;
  };
  const onDragEnd = (e) => {
    setActiveId(null);
    justDragged.current = Date.now();
    const { active, over } = e;
    if (onHold && touchStart.current && Math.hypot(e.delta.x, e.delta.y) < 8) {
      const item = local.find((i) => i.id === active.id);
      if (item) onHold(item, touchStart.current);
      return;
    }
    if (!over || active.id === over.id) return;
    const from = local.findIndex((i) => i.id === active.id);
    const to = local.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    const item = local[from];
    setLocal(arrayMove(local, from, to));
    haptic(6);
    onMove(item, to, local);
  };

  const activeIndex = activeId ? local.findIndex((i) => i.id === activeId) : -1;
  const active = activeIndex >= 0 ? local[activeIndex] : null;

  return html`
    <${DndContext}
      sensors=${sensors}
      collisionDetection=${closestCenter}
      modifiers=${[restrictToVerticalAxis, restrictToWindowEdges]}
      onDragStart=${onDragStart}
      onDragEnd=${onDragEnd}
      onDragCancel=${() => setActiveId(null)}
    >
      <${SortableContext} items=${local.map((i) => i.id)} strategy=${verticalListSortingStrategy}>
        <div
          onClickCapture=${(e) => {
            // a drag ends with a click; don't let it open the item
            if (Date.now() - justDragged.current < 250) e.stopPropagation();
          }}
        >
          <${AnimatePresence} initial=${false}>
            ${local.map(
              (item, i) => html`
                <${motion.div}
                  key=${item.id}
                  initial=${{ opacity: 0, height: 0 }}
                  animate=${{ opacity: 1, height: 'auto' }}
                  exit=${{ opacity: 0, height: 0, transition: { duration: 0.22, ease: [0.4, 0, 0.2, 1] } }}
                  transition=${{ type: 'spring', stiffness: 500, damping: 40 }}
                  style=${{ overflow: activeId ? 'visible' : 'hidden' }}
                >
                  <${SortableItem} id=${item.id} disabled=${disabled}>${renderItem(item, i)}</${SortableItem}>
                </${motion.div}>
              `,
            )}
          </${AnimatePresence}>
        </div>
      </${SortableContext}>
      ${createPortal(
        html`
          <${DragOverlay} dropAnimation=${dropAnimation} zIndex=${70}>
            ${active ? (renderOverlay ?? renderItem)(active, activeIndex) : null}
          </${DragOverlay}>
        `,
        document.body,
      )}
    </${DndContext}>
  `;
}
