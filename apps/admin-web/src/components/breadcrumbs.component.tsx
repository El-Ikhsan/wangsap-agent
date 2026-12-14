import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router';

export interface Crumb {
  label: string;
  /** Tanpa `to` = halaman saat ini. */
  to?: string;
}

/** Jejak navigasi ala konsol cloud: Lowongan › BB › Slot. */
export function Breadcrumbs(props: { items: readonly Crumb[] }) {
  return (
    <nav aria-label="Jejak navigasi" className="mb-2 text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        {props.items.map((c, i) => (
          <Fragment key={c.to ?? c.label}>
            {i > 0 && <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
            <li className="min-w-0">
              {c.to ? (
                <Link to={c.to} className="hover:text-foreground hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span aria-current="page" className="font-medium text-foreground">
                  {c.label}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
