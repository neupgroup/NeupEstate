"use client";

import React, { Children, createContext, useContext } from "react";
import { cn } from "@neup/core/utils";

type CardGroupItemConfig = {
    isFirst: boolean;
    isLast: boolean;
    isDetached: boolean;
    outerRadius: string;
    innerRadius: string;
    padding: string;
    surfaceColor: string;
};

const CardGroupItemContext = createContext<CardGroupItemConfig | null>(null);

type CardGroupProps = React.HTMLAttributes<HTMLDivElement> & {
    outerRadius?: string;
    innerRadius?: string;
    gap?: string;
    separationGap?: string;
    detachedIndexes?: number[];
    padding?: string;
    surfaceColor?: string;
};

// Render independent cards as one position-aware group with configurable design tokens.
export function CardGroup({
    children,
    className,
    style,
    outerRadius = "var(--card-group-radius-outer, 24px)",
    innerRadius = "var(--card-group-radius-inner, 6px)",
    gap = "var(--card-group-gap, 4px)",
    separationGap = "var(--card-group-separation-gap, 12px)",
    detachedIndexes = [],
    padding = "16px",
    surfaceColor = "var(--background-card, var(--card, white))",
    ...props
}: CardGroupProps) {
    const items = Children.toArray(children);
    const hasDetachedItems = detachedIndexes.length > 0;

    return (
        <div
            className={cn("flex w-full flex-col", className)}
            style={{ ...style, gap: hasDetachedItems ? 0 : gap }}
            {...props}
        >
            {items.map((child, index) => {
                const isDetached = detachedIndexes.includes(index);
                const isFirst = isDetached || index === 0 || detachedIndexes.includes(index - 1);
                const isLast = isDetached || index === items.length - 1 || detachedIndexes.includes(index + 1);
                const nextIsDetached = detachedIndexes.includes(index + 1);
                const marginBottom = index === items.length - 1 ? 0 : isDetached || nextIsDetached ? separationGap : gap;
                const itemContent = hasDetachedItems
                    ? <div className="w-full transition-[margin] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" style={{ marginBottom }}>{child}</div>
                    : child;

                return (
                    <CardGroupItemContext.Provider
                        key={childKey(child, index)}
                        value={{ isFirst, isLast, isDetached, outerRadius, innerRadius, padding, surfaceColor }}
                    >
                        {itemContent}
                    </CardGroupItemContext.Provider>
                );
            })}
        </div>
    );
}

type CardGroupItemProps = React.HTMLAttributes<HTMLDivElement>;

// Render one borderless, shadowless card with corners based on its position in CardGroup.
export function CardGroupItem({ className, style, ...props }: CardGroupItemProps) {
    const config = useContext(CardGroupItemContext);
    const outerRadius = config?.outerRadius ?? "var(--card-group-radius-outer, 24px)";
    const innerRadius = config?.innerRadius ?? "var(--card-group-radius-inner, 6px)";
    const topLeft = config?.isDetached || config?.isFirst ? outerRadius : innerRadius;
    const topRight = config?.isDetached || config?.isFirst ? outerRadius : innerRadius;
    const bottomRight = config?.isDetached || config?.isLast ? outerRadius : innerRadius;
    const bottomLeft = config?.isDetached || config?.isLast ? outerRadius : innerRadius;

    return (
        <div
            className={cn("w-full border-0 bg-[var(--card-group-surface-color)] p-[var(--card-group-padding)] shadow-none transition-[border-radius] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none", className)}
            style={{
                borderRadius: `${topLeft} ${topRight} ${bottomRight} ${bottomLeft}`,
                "--card-group-surface-color": config?.surfaceColor ?? "var(--background-card, var(--card, white))",
                "--card-group-padding": config?.padding ?? "16px",
                ...style,
            } as React.CSSProperties}
            {...props}
        />
    );
}

// Preserve explicit React keys while assigning stable keys to unkeyed group children.
function childKey(child: React.ReactNode, index: number): string {
    return React.isValidElement(child) && child.key != null ? String(child.key) : `card-group-item-${index}`;
}
