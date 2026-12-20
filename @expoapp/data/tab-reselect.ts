import { useEffect, useRef } from 'react';

type TabReselectHandler = () => void;
const tabReselectHandlers = new Map<string, Set<TabReselectHandler>>();

// Register a callback to run when a user presses the already-selected tab.
export function useTabReselect(tabName: string, handler: TabReselectHandler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const registeredHandlers = tabReselectHandlers.get(tabName) ?? new Set<TabReselectHandler>();
    const registeredHandler = () => handlerRef.current();
    registeredHandlers.add(registeredHandler);
    tabReselectHandlers.set(tabName, registeredHandlers);
    return () => {
      registeredHandlers.delete(registeredHandler);
      if (registeredHandlers.size === 0) tabReselectHandlers.delete(tabName);
    };
  }, [tabName]);
}

// Notify the active tab screen that its tab was pressed again.
export function notifyTabReselect(tabName: string) {
  tabReselectHandlers.get(tabName)?.forEach((handler) => handler());
}
