import { ListChecks, Refrigerator } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from '../ui/PageHeader.tsx';

/* Foundation-build versions of the main places. Each becomes real in its own phase. */

export function ListsPage() {
  return (
    <>
      <PageHeader overline="Lists" title="What you need, and what it will cost." />
      <EmptyState icon={<ListChecks className="size-6" strokeWidth={1.5} />} title="Nothing on the list" className="rise">
        Shopping lists with a live total against your grocery budget. Checking out records one expense and stocks your
        pantry in a single step.
      </EmptyState>
    </>
  );
}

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
