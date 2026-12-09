"use client";

import React, { Children, createContext, useContext } from "react";
import { cn } from "@neup/core/utils";

type CardGroupItemConfig = {
    index: number;
    count: number;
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
    padding = "16px",
    surfaceColor = "var(--card, white)",
    ...props
}: CardGroupProps) {
    const items = Children.toArray(children);

    return (
        <div
            className={cn("flex w-full flex-col", className)}
            style={{ ...style, gap }}
            {...props}
        >
            {items.map((child, index) => (
                <CardGroupItemContext.Provider
                    key={childKey(child, index)}
                    value={{ index, count: items.length, outerRadius, innerRadius, padding, surfaceColor }}
                >
                    {child}
                </CardGroupItemContext.Provider>
            ))}
        </div>
    );
}

type CardGroupItemProps = React.HTMLAttributes<HTMLDivElement>;

// Render one borderless, shadowless card with corners based on its position in CardGroup.
export function CardGroupItem({ className, style, ...props }: CardGroupItemProps) {
    const config = useContext(CardGroupItemContext);
    const index = config?.index ?? 0;
    const count = config?.count ?? 1;
    const outerRadius = config?.outerRadius ?? "var(--card-group-radius-outer, 24px)";
    const innerRadius = config?.innerRadius ?? "var(--card-group-radius-inner, 6px)";
    const topLeft = index === 0 ? outerRadius : innerRadius;
    const topRight = index === 0 ? outerRadius : innerRadius;
    const bottomRight = index === count - 1 ? outerRadius : innerRadius;
    const bottomLeft = index === count - 1 ? outerRadius : innerRadius;

    return (
        <div
            className={cn("w-full border-0 bg-[var(--card-group-surface-color)] p-[var(--card-group-padding)] shadow-none", className)}
            style={{
                borderRadius: `${topLeft} ${topRight} ${bottomRight} ${bottomLeft}`,
                "--card-group-surface-color": config?.surfaceColor ?? "var(--card, white)",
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
