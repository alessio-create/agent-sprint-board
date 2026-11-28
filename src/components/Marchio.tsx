import { PRODOTTO } from "@/prodotto";
import { cn } from "@/lib/utils";

/** Il quadratino del logo: la sigla del prodotto, su fondo primario. */
export function Marchio({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] bg-primary font-display text-base font-bold leading-none text-primary-foreground",
        className,
      )}
    >
      {PRODOTTO.sigla}
    </span>
  );
}
