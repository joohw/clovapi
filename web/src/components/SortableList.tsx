import { Fragment, useState, type ReactNode } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { useApp } from '../context';

export function SortableList<T extends { id: string }>({ members, onMove, children, scrollable = false }: {
  members: T[];
  onMove: (from: number, to: number) => void | Promise<unknown>;
  children: (member: T, index: number) => ReactNode;
  scrollable?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [pending, setPending] = useState<T[] | null>(null);
  const rows = pending ?? members;
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter}
      modifiers={scrollable ? [restrictToVerticalAxis] : [restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id || pending) return;
        const from = members.findIndex(m => m.id === active.id);
        const to = members.findIndex(m => m.id === over.id);
        if (from < 0 || to < 0) return;
        const saving = onMove(from, to);
        if (saving) {
          setPending(arrayMove(members, from, to));
          void saving.finally(() => setPending(null));
        }
      }}>
      <SortableContext items={rows} strategy={verticalListSortingStrategy} disabled={!!pending || rows.length < 2}>
        {rows.map((member, index) => <Fragment key={member.id}>{children(member, index)}</Fragment>)}
      </SortableContext>
    </DndContext>
  );
}

export function SortableRow({ id, className = '', dragWholeRow = false, children }: { id: string; dragWholeRow?: boolean; className?: string; children: ReactNode }) {
  const { tr } = useApp();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const label = tr('拖动排序，或按空格抓取后用方向键移动', 'Drag to reorder or press Space and use arrow keys');
  return (
    <div ref={setNodeRef} className={`sortable-row ${className} ${isDragging ? 'dragging' : ''}`}
      data-drag-row={dragWholeRow && listeners ? true : undefined}
      onPointerDown={dragWholeRow ? event => {
        if ((event.target as Element).closest('button, a, input, select, textarea, .row-actions')) return;
        listeners?.onPointerDown?.(event);
      } : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}>
      <button ref={setActivatorNodeRef} type="button" className="routing-grip" {...attributes} {...listeners}
        disabled={attributes['aria-disabled'] === true} title={label} aria-label={`${label} · ${id}`}>
        <GripVertical size={16} />
      </button>
      {children}
    </div>
  );
}
