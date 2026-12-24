import Link from "next/link";

/* Shared app bar — every page renders the same navigation so the franchise
   picker, Manager Mode IPL and squad workspace feel like one console. */
export function SiteHeader() {
  return (
    <header className='rounded-2xl border border-white/[0.08] bg-[#0b0c10]/95 px-5 py-4 shadow-[0_30px_70px_-50px_rgba(0,0,0,1)] sm:px-6'>
      <div className='flex flex-wrap items-center justify-between gap-4'>
        <Link href='/' aria-label='Dugout home' className='shrink-0'>
          <span
            className='block text-xl font-bold uppercase leading-none tracking-wide sm:text-2xl'
            style={{
              fontFamily: "var(--font-display)",
              color: "#f6cc1b",
              textShadow: "0 4px 24px rgba(246,204,27,.22)",
            }}>
            Dugout
          </span>
        </Link>

        <nav className='flex flex-wrap items-center gap-1.5' aria-label='Main'>
          <Link
            href='/#franchises'
            className='rounded-lg px-3 py-2 text-sm font-medium text-white/60 transition-colors hover:bg-white/[0.05] hover:text-white'>
            Franchises
          </Link>
          <Link
            href='/#trades'
            className='rounded-lg px-3 py-2 text-sm font-medium text-white/60 transition-colors hover:bg-white/[0.05] hover:text-white'>
            Trades
          </Link>
          <Link
            href='/season'
            className='inline-flex items-center gap-1.5 rounded-lg bg-[#f6cc1b] px-4 py-2 text-sm font-semibold text-[#111214] shadow-[0_10px_30px_-14px_rgba(246,204,27,.75)] transition-colors hover:bg-[#ffd84a]'>
            <span
              className='h-1.5 w-1.5 rounded-full bg-[#1f7a3a] shadow-[0_0_8px_rgba(31,122,58,.7)]'
              aria-hidden='true'
            />
            Manager Mode IPL
          </Link>
        </nav>
      </div>
    </header>
  );
}
