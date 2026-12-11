import React from 'react';
import Image from 'next/image';
import { CheckCircle2 } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { cn } from '@/lib/utils/cn';

export interface ImageTextSectionProps {
  badge?: string;
  title: string;
  description: string;
  bullets?: string[];
  image: { src: string; alt: string; width: number; height: number };
  imagePosition?: 'left' | 'right';
  action?: { label: string; href: string };
  tintedBackground?: boolean;
}

export function ImageTextSection({
  badge,
  title,
  description,
  bullets = [],
  image,
  imagePosition = 'right',
  action,
  tintedBackground = false,
}: ImageTextSectionProps) {
  return (
    <SectionWrapper className={cn(tintedBackground && 'bg-card border-y border-border')}>
      <PageContainer>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className={cn('lg:col-span-6 space-y-5', imagePosition === 'left' && 'lg:order-2')}>
            {badge && <Badge variant="primary">{badge}</Badge>}
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</h2>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">{description}</p>

            {bullets.length > 0 && (
              <ul className="space-y-2.5 pt-1">
                {bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 text-sm text-foreground">
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            )}

            {action && (
              <div className="pt-2">
                <Button variant="outline" size="md" href={action.href}>
                  {action.label}
                </Button>
              </div>
            )}
          </div>

          <div className={cn('lg:col-span-6', imagePosition === 'left' && 'lg:order-1')}>
            <div className="group overflow-hidden rounded-xl border border-border bg-background shadow-md shadow-slate-900/5 transition-shadow duration-300 hover:shadow-xl">
              <Image
                src={image.src}
                alt={image.alt}
                width={image.width}
                height={image.height}
                className="w-full h-auto object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
            </div>
          </div>
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
