'use client';

import React, { useState } from 'react';
import { cn } from '@/lib/utils/cn';

export interface TabItem {
  id: string;
  label: string;
  content: React.ReactNode;
}

export function Tabs({
  items,
  defaultTabId,
  className,
}: {
  items: TabItem[];
  defaultTabId?: string;
  className?: string;
}) {
  const [activeId, setActiveId] = useState(defaultTabId || items[0]?.id || '');
  const activeTab = items.find((t) => t.id === activeId) || items[0];

  return (
    <div className={cn('space-y-4', className)}>
      <div
        role="tablist"
        className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted/60 p-1"
      >
        {items.map((tab) => {
          const active = tab.id === activeTab?.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveId(tab.id)}
              className={cn(
                'rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {activeTab && <div role="tabpanel">{activeTab.content}</div>}
    </div>
  );
}
