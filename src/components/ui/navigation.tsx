"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";

/* --- Tabs Primitives --- */
interface TabsContextValue {
  value: string;
  onValueChange: (val: string) => void;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

function useTabsContext() {
  const context = React.useContext(TabsContext);
  if (!context) {
    throw new Error("Tabs components must be used within a <Tabs /> provider");
  }
  return context;
}

export interface TabsProps {
  value: string;
  onValueChange: (val: string) => void;
  children: React.ReactNode;
  className?: string;
}

export function Tabs({ value, onValueChange, children, className }: TabsProps) {
  return (
    <TabsContext.Provider value={{ value, onValueChange }}>
      <div className={cn("w-full flex flex-col space-y-4", className)}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export interface TabsListProps {
  children: React.ReactNode;
  className?: string;
}

export function TabsList({ children, className }: TabsListProps) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex h-11 items-center justify-start rounded-[var(--radius)] bg-surface border border-border p-1 text-muted-foreground overflow-x-auto max-w-full scrollbar-none",
        className
      )}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps {
  value: string;
  children: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
}

export function TabsTrigger({
  value,
  children,
  className,
  icon,
}: TabsTriggerProps) {
  const { value: activeValue, onValueChange } = useTabsContext();
  const isSelected = activeValue === value;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isSelected}
      onClick={() => onValueChange(value)}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-sm)] px-3.5 py-1.5 text-xs font-semibold tracking-wide transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-press",
        isSelected
          ? "bg-surface-elevated text-primary shadow-sm border border-border/80"
          : "text-muted-foreground hover:text-foreground hover:bg-surface-elevated/40",
        className
      )}
    >
      {icon && <span className="h-3.5 w-3.5 shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
}

export interface TabsContentProps {
  value: string;
  children: React.ReactNode;
  className?: string;
}

export function TabsContent({ value, children, className }: TabsContentProps) {
  const { value: activeValue } = useTabsContext();
  if (activeValue !== value) return null;
  return (
    <div
      role="tabpanel"
      className={cn("focus-visible:outline-none animate-in fade-in-50 duration-150", className)}
    >
      {children}
    </div>
  );
}

/* --- Breadcrumb --- */
export interface BreadcrumbItem {
  label: string;
  href?: string;
  active?: boolean;
}

export function Breadcrumb({ items, className }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("flex items-center space-x-1.5 text-xs", className)}>
      {items.map((item, index) => (
        <React.Fragment key={index}>
          {index > 0 && <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />}
          {item.active ? (
            <span className="font-semibold text-foreground">{item.label}</span>
          ) : (
            <span className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
              {item.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

/* --- Page Header --- */
export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  backAction?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  subtitle,
  badge,
  action,
  backAction,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn("flex items-center justify-between gap-4 py-3 border-b border-border/60", className)}>
      <div className="flex items-center gap-3">
        {backAction}
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl md:text-2xl font-extrabold tracking-tight text-foreground">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </header>
  );
}

/* --- Mobile Bottom Nav Foundation --- */
export interface MobileBottomNavItemProps {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick?: () => void;
  badgeCount?: number;
}

export function MobileBottomNavItem({
  icon,
  label,
  active = false,
  onClick,
  badgeCount,
}: MobileBottomNavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-1 flex-col items-center justify-center py-2 min-h-[52px] transition-colors touch-press relative",
        active ? "text-primary" : "text-muted-foreground hover:text-foreground"
      )}
    >
      <div className="relative">
        <span className="h-5 w-5 block">{icon}</span>
        {typeof badgeCount === "number" && badgeCount > 0 && (
          <span className="absolute -top-1 -right-2.5 h-4 w-4 rounded-full bg-primary text-[9px] font-bold text-primary-foreground flex items-center justify-center">
            {badgeCount}
          </span>
        )}
      </div>
      <span className="text-[10px] font-semibold mt-1 tracking-wider uppercase">
        {label}
      </span>
      {active && (
        <span className="absolute bottom-1 h-0.5 w-6 rounded-full bg-primary" />
      )}
    </button>
  );
}

export function MobileBottomNav({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <nav
      aria-label="Mobile Navigation"
      className={cn(
        "fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-border bg-surface-elevated/95 backdrop-blur-md px-2 pb-[env(safe-area-inset-bottom,8px)] shadow-elevated md:hidden",
        className
      )}
    >
      {children}
    </nav>
  );
}
