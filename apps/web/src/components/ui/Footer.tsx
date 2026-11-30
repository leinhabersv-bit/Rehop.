import { RideLogo } from './RideLogo';

export function Footer() {
  return <footer className="border-t border-[#d9dbe7] bg-[#fff9f0]">
    <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 sm:px-8">
      <RideLogo className="h-auto w-24 rounded-md sm:w-28" />
      <p className="text-xs text-[#45536c]">Rides, fares, and pickup updates are simulated.</p>
    </div>
  </footer>;
}
