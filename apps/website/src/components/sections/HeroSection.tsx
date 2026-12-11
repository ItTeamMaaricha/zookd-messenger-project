import React from 'react';
import Image from 'next/image';
import { Badge, Button } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { cn } from '@/lib/utils/cn';

export interface HeroAction {
  label: string;
  href: string;
  variant?: 'primary' | 'secondary' | 'outline';
  external?: boolean;
  download?: boolean | string;
}

export interface HeroSectionProps {
  badgeText?: string;
  title: string;
  description: string;
  actions?: HeroAction[];
  image?: { src: string; alt: string; width: number; height: number };
  highlights?: string[];
  align?: 'left' | 'center';
}

export function HeroSection({
  badgeText,
  title,
  description,
  actions = [],
  image,
  highlights = [],
  align = 'left',
}: HeroSectionProps) {
  const isCentered = align === 'center' && !image;

  return (
    <SectionWrapper className="border-b border-border bg-card/30">
      <PageContainer>
        <div
          className={cn(
            'grid gap-10 lg:gap-12 items-center',
            image ? 'lg:grid-cols-12' : 'grid-cols-1',
            isCentered && 'text-center max-w-3xl mx-auto'
          )}
        >
          <div className={cn('space-y-6', image ? 'lg:col-span-6' : '')}>
            {badgeText && (
              <Badge variant="primary" dot>
                {badgeText}
              </Badge>
            )}

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground leading-[1.15]">
              {title}
            </h1>

            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl">
              {description}
            </p>

            {actions.length > 0 && (
              <div className={cn('flex flex-wrap gap-3 pt-1', isCentered && 'justify-center')}>
                {actions.map((act) => (
                  <Button
                    key={act.label}
                    variant={act.variant || 'primary'}
                    size="lg"
                    href={act.href}
                    external={act.external}
                    download={act.download}
                  >
                    {act.label}
                  </Button>
                ))}
              </div>
            )}

            {highlights.length > 0 && (
              <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-xs text-muted-foreground">
                {highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {image && (
            <div className="lg:col-span-6">
              <div className="group overflow-hidden rounded-xl border border-border bg-background shadow-xl shadow-slate-900/5 animate-float-slow">
                <Image
                  src={image.src}
                  alt={image.alt}
                  width={image.width}
                  height={image.height}
                  priority
                  className="w-full h-auto object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
              </div>
            </div>
          )}
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
