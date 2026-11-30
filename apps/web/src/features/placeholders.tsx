import { Refrigerator } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from '../ui/PageHeader.tsx';

/* Foundation-build versions of the main places. Each becomes real in its own phase. */

export function PantryPage() {
  return (
    <>
      <PageHeader overline="Pantry" title="What’s at home, and what to cook." />
      <EmptyState icon={<Refrigerator className="size-6" strokeWidth={1.5} />} title="Your pantry is empty" className="rise">
        Track food and household supplies in real units, see what expires soon, and get vegetarian recipes from what you
        already have.
      </EmptyState>
    </>
  );
}
