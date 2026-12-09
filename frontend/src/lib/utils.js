import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Standard shadcn/ui-style class merge: clsx resolves conditional/array/
// falsy class inputs into one string, twMerge then resolves any conflicting
// Tailwind utilities in that string (e.g. two different `bg-*` classes) by
// keeping only the last one - which plain string concatenation or clsx alone
// cannot do, since both would just leave both classes present and let CSS's
// own (fragile, source-order-dependent) cascade decide.
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
