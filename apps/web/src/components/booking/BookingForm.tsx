'use client';

import React, { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Route } from 'lucide-react';
import { Button } from '@/components/ui';
import { api } from '@/lib/api/client';
import { DEFAULT_PICKUP_WAIT } from '@/lib/pickup';
import type { Location, RecoveryPolicy } from '@/types';
import { LocationInput } from './LocationInput';
import { TripRoute } from './TripRoute';
import { AiRequestInput, type ParsedIntentResult } from './AiRequestInput';
import { IntentReviewCard } from './IntentReviewCard';
import { friendlyScenario } from './scenario-copy';

export interface BookingFormProps {
  initialPickup?: string | Location;
  initialDropoff?: string | Location;
  initialMaxFare?: number;
  initialAutoRebook?: boolean;
  initialScenario?: string;
  className?: string;
}

export const SIMULATED_BASE_TIME = '2026-11-23T08:30:00Z';

export function calculateNeedBy(needInMinutes: number, baseTime: string = SIMULATED_BASE_TIME): string {
  const simulatedBase = Date.parse(baseTime);
  return new Date(simulatedBase + needInMinutes * 60000).toISOString();
}

const PICKUP_POLICY: Omit<RecoveryPolicy, 'auto_rebook_on_confirmed_driver_cancel' | 'max_total_fare_inr'> = {
  max_recovery_attempts: 2,
  preemptive_switch_requires_approval: true,
  allow_same_provider_retry: true,
  max_cancellation_fee_inr: 100,
};

export function BookingForm({
  initialPickup = 'VIT Chennai',
  initialDropoff = 'Chennai Airport',
  initialMaxFare = 650,
  initialAutoRebook = true,
  initialScenario = 'S01',
  className = '',
}: BookingFormProps) {
  const router = useRouter();
  const submitting = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [navigating, startTransition] = useTransition();

  // Locations query from backend
  const { data: locationData, isLoading: loadingLocations, isError: locationError, refetch: reloadLocations } = useQuery({
    queryKey: ['locations'],
    queryFn: api.locations,
    staleTime: 60000,
    retry: 1,
  });

  const availableLocations: Location[] = locationData?.locations ?? [];

  const [scenarioId, setScenarioId] = useState(initialScenario);
  const scenarioSelectRef = useRef<HTMLSelectElement>(null);
  const scenarioRef = useRef(initialScenario);
  const selectScenario = (next: string) => {
    scenarioRef.current = next;
    setScenarioId(next);
  };
  const scenarios = useQuery({
    queryKey: ['demo-scenarios'],
    queryFn: api.demoScenarios,
    staleTime: 60_000,
    retry: false,
  });
  const demoOptions = scenarios.data?.filter(option => option.id !== 'S01').map(friendlyScenario) ?? [];
  const selectedScenario = demoOptions.find(option => option.id === scenarioId);
  const featuredScenarios = demoOptions.filter(option => option.id === 'S03' || option.id === 'S04');
  const autoRebookScenario = scenarioId === 'S04';

  // Form states
  const [pickup, setPickup] = useState(typeof initialPickup === 'string' ? initialPickup : initialPickup.label);
  const [dropoff, setDropoff] = useState(typeof initialDropoff === 'string' ? initialDropoff : initialDropoff.label);
  const [selectedPickup, setSelectedPickup] = useState(typeof initialPickup === 'string' ? null : initialPickup);
  const [selectedDropoff, setSelectedDropoff] = useState(typeof initialDropoff === 'string' ? null : initialDropoff);
  const [maxFare, setMaxFare] = useState(String(initialMaxFare));
  const [autoRebook, setAutoRebook] = useState(initialAutoRebook);
  // AI parsed intent state
  const [parsedIntent, setParsedIntent] = useState<ParsedIntentResult | null>(null);

  // Submission states
  const [busy, setBusy] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Handle AI parsing event
  const handleIntentParsed = (result: ParsedIntentResult) => {
    setParsedIntent(result);
  };

  const handleIntentConfirmed = (confirmed: {
    pickup: string;
    dropoff: string;
    maxFare?: number | null;
  }) => {
    setPickup(confirmed.pickup);
    setDropoff(confirmed.dropoff);
    if (typeof confirmed.maxFare === 'number' && Number.isFinite(confirmed.maxFare) && confirmed.maxFare >= 1) {
      setMaxFare(String(Math.round(confirmed.maxFare)));
    }
    setSelectedPickup(null);
    setSelectedDropoff(null);
    setParsedIntent(null);
    form.current?.focus();
  };

  const resolveLocation = (label: string) => availableLocations.find(
    (location) => location.label.toLowerCase() === label.trim().toLowerCase(),
  );
  const fromLoc = selectedPickup ?? resolveLocation(pickup);
  const toLoc = selectedDropoff ?? resolveLocation(dropoff);
  const sameLocation = fromLoc && toLoc && (
    fromLoc.label.trim().toLowerCase() === toLoc.label.trim().toLowerCase() ||
    (fromLoc.lat === toLoc.lat && fromLoc.lng === toLoc.lng)
  );

  const executeSubmission = async () => {
    if (submitting.current || navigating) return;
    setValidationError(null);
    const actualPickup = pickup;
    const actualDropoff = dropoff;

    // Validation
    if (!actualPickup.trim()) {
      setValidationError('Please specify a pickup location.');
      return;
    }
    if (!actualDropoff.trim()) {
      setValidationError('Please specify a destination.');
      return;
    }
    if (sameLocation) {
      setValidationError('Pickup and destination must be different locations.');
      return;
    }
    if (!fromLoc || !toLoc) {
      setValidationError('Search for your pickup and destination, then choose a result for each.');
      return;
    }
    const parsedFare = Number(maxFare);
    if (!Number.isFinite(parsedFare) || parsedFare < 1 || parsedFare > 100000) {
      setValidationError('Enter a valid max fare between ₹1 and ₹1,00,000.');
      return;
    }
    submitting.current = true;
    setBusy(true);

    try {
      const domScenario = scenarioSelectRef.current?.value;
      const resolvedScenario = (domScenario && (domScenario === 'S01' || demoOptions.some((o) => o.id === domScenario)))
        ? domScenario
        : scenarioRef.current || scenarioId;
      const policy = {
        ...PICKUP_POLICY,
        max_total_fare_inr: parsedFare,
        auto_rebook_on_confirmed_driver_cancel: resolvedScenario === 'S04' || autoRebook,
      };
      const journey = await api.createJourney(fromLoc, toLoc, policy, calculateNeedBy(DEFAULT_PICKUP_WAIT), resolvedScenario);
      const params = new URLSearchParams({ journey: journey.id });
      if (resolvedScenario !== 'S01') params.set('scenario', resolvedScenario);
      startTransition(() => {
        router.push(`/compare?${params}`);
      });
    } catch (err) {
      setValidationError(
        `Couldn’t find rides. ${err instanceof Error ? err.message : 'Please try again.'}`
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSubmission();
  };

  return (
    <div className={`mx-auto flex w-full max-w-6xl flex-col gap-4 max-sm:gap-3 ${className}`}>
      <details className="rounded-2xl border border-[#dedce9] bg-[#f0edff] px-4 py-3 text-[#382b70] max-sm:px-3 max-sm:py-0 max-sm:open:pb-3 lg:w-[min(100%,32rem)]">
        <summary data-help="describe-trip" className="cursor-pointer rounded-md py-1 text-sm font-bold max-sm:min-h-11 max-sm:py-3">Describe your trip with AI</summary>
        <div className="mt-3"><AiRequestInput onIntentParsed={handleIntentParsed} /></div>
      </details>

      {parsedIntent && (
        <IntentReviewCard
          key={parsedIntent.original_text}
          locations={availableLocations}
          intent={parsedIntent}
          onConfirmAndFind={handleIntentConfirmed}
          onEditManually={() => setParsedIntent(null)}
        />
      )}

      <form ref={form} tabIndex={-1} onSubmit={handleSubmit} className="ride-planner grid min-w-0 gap-3 rounded-[26px] border border-[#e0dceb] bg-[#fffdf8] p-3 max-sm:rounded-3xl max-sm:shadow-[0_8px_24px_#171b370a] sm:gap-4 sm:p-6 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-x-6">
        <section aria-labelledby="trip-route" className="grid min-w-0 gap-2">
          <h2 id="trip-route" className="text-lg font-extrabold">Trip route</h2>
          {loadingLocations && <p role="status" className="text-sm text-[#475673]">Loading pickup points…</p>}
          {locationError && <p role="alert" className="text-sm text-[#a42644]">Pickup points unavailable. <button type="button" className="underline" onClick={() => void reloadLocations()}>Try again</button></p>}
          <LocationInput
            pickup={pickup}
            dropoff={dropoff}
            onPickupChange={(value) => { setPickup(value); setSelectedPickup(null); }}
            onDropoffChange={(value) => { setDropoff(value); setSelectedDropoff(null); }}
            onPickupSelect={(place) => { setPickup(place.label); setSelectedPickup(place); }}
            onDropoffSelect={(place) => { setDropoff(place.label); setSelectedDropoff(place); }}
            onSwap={() => {
              setPickup(dropoff);
              setDropoff(pickup);
              setSelectedPickup(selectedDropoff);
              setSelectedDropoff(selectedPickup);
            }}
            availableLocations={availableLocations}
          />
          <div className="flex flex-wrap gap-x-4 text-sm font-bold text-[#173ed7]">
            <a href="#practice-scenarios" className="inline-flex min-h-11 items-center underline underline-offset-4">See practice scenarios</a>
            <a href="#route-timing-preview" className="inline-flex min-h-11 items-center underline underline-offset-4 lg:hidden">See route and timing</a>
          </div>
          <div data-help="fare-limit" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#d9dbe7] bg-[#f4f6ff] p-3">
            <div>
              <label htmlFor="max-fare" className="block text-sm font-extrabold text-[#171b37]">Max fare (₹)</label>
              <p id="max-fare-detail" className="text-xs text-[#475673]">Applies to your ride and any replacement.</p>
            </div>
            <input id="max-fare" type="number" inputMode="numeric" min={1} max={100000} step={1} required
              aria-describedby="max-fare-detail" value={maxFare} onChange={(event) => setMaxFare(event.target.value)}
              className="min-h-11 w-28 rounded-xl border border-[#a5b4d4] bg-white px-3 text-base font-bold text-[#171b37] focus-visible:outline-2 focus-visible:outline-[#173ed7]" />
          </div>
          <label data-help="auto-rebook" className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#dedce9] bg-[#f0edff] p-3 text-[#382b70]">
            <input type="checkbox" role="switch" checked={autoRebookScenario || autoRebook} disabled={autoRebookScenario} onChange={(event) => setAutoRebook(event.target.checked)}
              className="size-5 shrink-0 accent-[#563580]" aria-describedby="auto-rebook-detail" />
            <span>
              <span className="block text-sm font-bold">Auto-rebook if my driver cancels</span>
              <span id="auto-rebook-detail" className="block text-xs leading-relaxed">{autoRebookScenario
                ? 'This practice ride demonstrates automatic rebooking within your max fare. Confirm it when you book.'
                : 'After a confirmed cancellation, RIDE & SEEK can book an eligible replacement within your max fare. A stalled pickup still needs your approval to switch.'}</span>
            </span>
          </label>
          <section id="practice-scenarios" aria-labelledby="try-scenario-title" className="grid scroll-mt-20 gap-2 rounded-2xl border border-[#d3c9ef] bg-[#f0edff] p-3 text-[#171b37]">
            <div data-help="scenario" className="grid gap-1">
              <h3 id="try-scenario-title" className="text-sm font-extrabold text-[#382b70]">Try a scenario</h3>
              {featuredScenarios.map(scenario => <button key={scenario.id} type="button" aria-pressed={scenarioId === scenario.id}
                onClick={() => selectScenario(scenario.id)}
                className="min-h-11 rounded-xl bg-[#fffdf8] px-3 text-left text-sm font-bold text-[#382b70] ring-1 ring-inset ring-[#b8a8e2] hover:bg-white focus-visible:outline-2 focus-visible:outline-[#563580] aria-pressed:bg-[#e0d7fb]">
                {scenario.id === 'S03' ? 'Recommended' : 'Try'} · {scenario.title}
              </button>)}
            </div>
            {scenarios.isLoading && <p role="status" className="text-sm text-[#475673]">Loading scenarios…</p>}
            {scenarios.isError && <p role="alert" className="text-sm text-[#a42644]">Scenarios are unavailable. <button type="button" className="underline" onClick={() => void scenarios.refetch()}>Try again</button></p>}
            {scenarios.isSuccess && demoOptions.length === 0 && <p className="text-sm text-[#475673]">No scenarios are available right now.</p>}
            <label htmlFor="pickup-scenario" className="text-sm font-semibold">Pickup scenario</label>
            <select id="pickup-scenario" ref={scenarioSelectRef} aria-describedby="pickup-scenario-description"
              value={scenarioId} onChange={(e) => selectScenario(e.target.value)}
              className="min-h-11 w-full min-w-0 scroll-mb-36 rounded-xl border border-[#a5b4d4] bg-white px-3 text-base">
              <option value="S01">Standard pickup</option>
              {scenarioId !== 'S01' && !selectedScenario && <option value={scenarioId} disabled>Unavailable scenario</option>}
              {demoOptions.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
            </select>
            <p id="pickup-scenario-description" className="text-sm text-[#475673]">
              {selectedScenario ? selectedScenario.one_line_description : 'Choose a practice scenario to see how Ride & Seek handles pickup problems.'}
            </p>
          </section>
          <div className="sticky bottom-[calc(var(--mobile-tab-space,0px)+0.5rem)] z-10 min-w-0 rounded-xl bg-[#fffdf8] py-1">
            {validationError && <p role="alert" className="mb-2 px-2 text-sm font-semibold text-[#a42644]">{validationError}</p>}
            <Button data-help="find-ride" type="submit" fullWidth size="lg" disabled={!locationData || !!parsedIntent || navigating || (scenarioId !== 'S01' && !selectedScenario)} loading={busy || navigating} loadingText="Finding rides…" rightIcon={<ArrowRight size={18} aria-hidden="true" />}>
              Find my ride
            </Button>
          </div>
        </section>

        <div id="route-timing-preview" className="min-w-0 scroll-mt-20 lg:col-start-2 lg:row-start-1">
          {fromLoc && toLoc && !sameLocation ? <TripRoute pickup={fromLoc} dropoff={toLoc} /> : (
            <div className="flex items-center gap-3 rounded-2xl bg-[#edf1ff] p-4 text-[#354569] lg:min-h-60 lg:flex-col lg:justify-center lg:text-center">
              <Route size={24} className="shrink-0 text-[#173ed7]" aria-hidden="true" />
              <p className="text-sm font-semibold">Choose a pickup and destination to see the route, time and distance.</p>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}

export default BookingForm;
