import React from 'react';
import { Check, Minus } from 'lucide-react';
import { Table } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

export interface ComparisonRow {
  capability: string;
  zookd: string | boolean;
  standard: string | boolean;
}

export function ComparisonSection({
  title,
  subtitle,
  rows,
}: {
  title: string;
  subtitle: string;
  rows: ComparisonRow[];
}) {
  const renderCell = (val: string | boolean, highlight = false) => {
    if (typeof val === 'boolean') {
      return val ? (
        <Check className={`h-4 w-4 ${highlight ? 'text-primary' : 'text-success'}`} aria-label="Supported" />
      ) : (
        <Minus className="h-4 w-4 text-muted-foreground" aria-label="Not supported" />
      );
    }
    return <span className={highlight ? 'font-medium text-foreground' : 'text-muted-foreground'}>{val}</span>;
  };

  return (
    <SectionWrapper>
      <PageContainer className="space-y-8">
        <div className="max-w-2xl space-y-2.5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</h2>
          <p className="text-sm sm:text-base text-muted-foreground">{subtitle}</p>
        </div>

        <Table>
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-5 py-3.5">Capability</th>
              <th className="px-5 py-3.5 text-primary">Zookd Messenger</th>
              <th className="px-5 py-3.5">Standard Chat Apps</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-xs sm:text-sm">
            {rows.map((r) => (
              <tr key={r.capability} className="hover:bg-muted/20">
                <td className="px-5 py-3.5 font-medium text-foreground">{r.capability}</td>
                <td className="px-5 py-3.5">{renderCell(r.zookd, true)}</td>
                <td className="px-5 py-3.5">{renderCell(r.standard, false)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </PageContainer>
    </SectionWrapper>
  );
}
