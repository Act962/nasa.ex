"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { cn } from "@/lib/utils";

interface DragHandleProps extends Pick<ReturnType<typeof useSortable>, "attributes" | "listeners"> {
  registerHandle: (element: HTMLElement | null) => void;
}

const HANDLE_CLASS =
  "absolute right-2 top-2 z-20 flex size-11 items-center justify-center rounded-md text-muted-foreground md:right-3 md:top-3 md:size-8";

const AUTO_SCROLL_ACCELERATION = 5;
// Folga até a borda: a barra de navegação do celular cobre o fim da tela.
const LIST_EDGE_MARGIN_PX = 120;
const SCREEN_EDGE_ZONE_RATIO = 0.25;

const DragHandleContext = createContext<DragHandleProps | null>(null);

/** Fica fora do link do card: arrastar nunca abre o tracking. */
export function TrackingDragHandle({ trackingName }: { trackingName: string }) {
  const handle = useContext(DragHandleContext);
  // Sem contexto é a cópia flutuante: só desenha a alça, para o card não mudar de aparência ao ser pego.
  if (!handle) {
    return (
      <span aria-hidden className={cn(HANDLE_CLASS, "bg-accent text-foreground")}>
        <GripVertical className="size-4" />
      </span>
    );
  }
  const { attributes, listeners, registerHandle } = handle;

  return (
    <button
      type="button"
      ref={registerHandle}
      data-guide={GUIDE_ANCHORS.trackingReorder.id}
      title="Arraste para mudar a ordem"
      className={cn(
        HANDLE_CLASS,
        "cursor-grab touch-none select-none [-webkit-touch-callout:none] transition-colors hover:bg-accent hover:text-foreground active:cursor-grabbing",
      )}
      {...attributes}
      {...listeners}
      aria-label={`Mudar a posição de ${trackingName}`}
    >
      <GripVertical className="size-4" />
    </button>
  );
}

function SortableTracking({ id, isDisabled, children }: { id: string; isDisabled: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: isDisabled,
  });

  return (
    <DragHandleContext.Provider value={{ attributes, listeners, registerHandle: setActivatorNodeRef }}>
      <div
        ref={setNodeRef}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={cn(isDragging && "opacity-30")}
      >
        {children}
      </div>
    </DragHandleContext.Provider>
  );
}

interface SortableTrackingGridProps<Item extends { id: string }> {
  items: Item[];
  isDisabled: boolean;
  className: string;
  onReorder: (orderedIds: string[]) => void;
  renderItem: (item: Item) => ReactNode;
}

export function SortableTrackingGrid<Item extends { id: string }>({
  items,
  isDisabled,
  className,
  onReorder,
  renderItem,
}: SortableTrackingGridProps<Item>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const gridRef = useRef<HTMLDivElement>(null);
  const floatingCardRef = useRef<HTMLDivElement>(null);

  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState(true);

  // Sem este limite, segurar o card perto da borda rola a página para muito além da lista.
  // O `canScroll` do dnd-kit não serve: com o dedo parado, ele não é consultado de novo.
  const canScrollWithinList = () => {
    const gridBounds = gridRef.current?.getBoundingClientRect();
    const floatingTop = floatingCardRef.current?.getBoundingClientRect().top;
    if (!gridBounds || floatingTop === undefined) return true;
    const edgeZone = window.innerHeight * SCREEN_EDGE_ZONE_RATIO;
    if (floatingTop > window.innerHeight - edgeZone) {
      return gridBounds.bottom > window.innerHeight - LIST_EDGE_MARGIN_PX;
    }
    if (floatingTop < edgeZone) return gridBounds.top < LIST_EDGE_MARGIN_PX;
    // No meio da tela fica ligada: ao desligar, o dnd-kit esquece a direção do arraste.
    return true;
  };

  const [activeId, setActiveId] = useState<string | null>(null);
  // O cache do TanStack avisa a tela um instante depois; sem esta ordem local os cards voltariam ao lugar antigo ao soltar.
  const [droppedOrder, setDroppedOrder] = useState<string[] | null>(null);
  const receivedOrderKey = items.map((item) => item.id).join();
  const [lastReceivedOrderKey, setLastReceivedOrderKey] = useState(receivedOrderKey);
  if (receivedOrderKey !== lastReceivedOrderKey) {
    setLastReceivedOrderKey(receivedOrderKey);
    setDroppedOrder(null);
  }

  const itemById = new Map(items.map((item) => [item.id, item]));
  const orderedItems = droppedOrder?.flatMap((itemId) => itemById.get(itemId) ?? []) ?? items;
  const itemIds = orderedItems.map((item) => item.id);
  const activeItem = activeId ? itemById.get(activeId) : undefined;

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const nextOrder = arrayMove(itemIds, itemIds.indexOf(String(active.id)), itemIds.indexOf(String(over.id)));
    setDroppedOrder(nextOrder);
    onReorder(nextOrder);
  };

  return (
    <DndContext
      id="tracking-order"
      sensors={sensors}
      collisionDetection={closestCenter}
      autoScroll={{ acceleration: AUTO_SCROLL_ACCELERATION, enabled: isAutoScrollEnabled }}
      onDragStart={({ active }: DragStartEvent) => {
        setIsAutoScrollEnabled(true);
        setActiveId(String(active.id));
      }}
      onDragMove={() => setIsAutoScrollEnabled(canScrollWithinList())}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <SortableContext items={itemIds} strategy={rectSortingStrategy}>
        <div ref={gridRef} className={className}>
          {orderedItems.map((item) => (
            <SortableTracking key={item.id} id={item.id} isDisabled={isDisabled}>
              {renderItem(item)}
            </SortableTracking>
          ))}
        </div>
      </SortableContext>
      <DragOverlay>
        {activeItem && (
          <div ref={floatingCardRef} className="h-full cursor-grabbing rounded-[var(--radius)] shadow-2xl">
            {renderItem(activeItem)}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
