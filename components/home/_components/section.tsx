
/*
::neup.documentation::home-section-wrapper

Shared homepage section wrapper that provides consistent spacing and container width.

::end
*/

import { cn } from "@neup/core/utils";

type SectionProps = {
  children: React.ReactNode;
  className?: string;
};

// Let the homepage's section order select the theme-aware odd or even surface.
export const Section = ({ children, className }: SectionProps) => (
  <section className={cn("w-full py-12 transition-colors duration-300", className)}>
    <div className="container mx-auto px-4 sm:px-6 lg:px-8">
      {children}
    </div>
  </section>
);
