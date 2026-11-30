'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  AlertCircle,
  MapPin,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { api, ApiError } from '@/lib/api/client';
import { providerName, type Journey } from '@/types';
import { hasConfirmedRide, isQuoteExpired, isQuoteWithinPolicy, recommendRide } from '@/lib/pickup';
import { rememberRide } from '@/lib/recent-rides';
import { useActiveRide } from '@/components/journey/ActiveRide';
import { BookingProgress } from './BookingProgress';

export function CompareScreen() {
  const router = useRouter();
  const cache = useQueryClient();
  const searchParams = useSearchParams();
  const { setBookingHandoff } = useActiveRide();

  // Resolve target journey ID
  const queryJourneyId = searchParams.get('journey');

  // Fetch journey data
  const {
    data: journey,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useQuery<Journey>({
    queryKey: ['journey', queryJourneyId],
    queryFn: async () => {
      if (!queryJourneyId) {
        throw new Error('No active simulated journey found. Please start by choosing your pickup and destination.');
      }
      return await api.journey(queryJourneyId);
    },
    enabled: !!queryJourneyId,
    staleTime: 30000,
    retry: 1,
  });

  const [isBooking, setIsBooking] = useState(false);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);
  const [refreshQuotes, setRefreshQuotes] = useState(false);
  const [declined, setDeclined] = useState<{ journeyId: string; quoteIds: string[] }>();
  const declinedQuotes = declined && declined.journeyId === queryJourneyId ? declined.quoteIds : [];
  useEffect(() => () => setBookingHandoff(false), [setBookingHandoff]);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [hasOtherRide, setHasOtherRide] = useState(false);

  const inFlight = useRef(false);
  const errorNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isBooking && bookingError) errorNotice.current?.scrollIntoView({ block: 'nearest' });
  }, [isBooking, bookingError]);
  const [retryReady, setRetryReady] = useState(false);
  const [pendingAttempt, setPendingAttempt] = useState<{
    journeyId: string;
    quoteId: string;
    version: number;
    key: string;
    providerUncertain?: boolean;
  } | null>(null);
  const blocked = journey?.booking_uncertain || journey?.state === 'RECONCILING';
  const attempt = !blocked && pendingAttempt?.journeyId === queryJourneyId ? pendingAttempt : null;

  const retryRecommendation = (snapshot: Journey, excluded: string[]) =>
    recommendRide({ ...snapshot, quotes: snapshot.quotes.filter(quote => !excluded.includes(quote.quote_id)) });
  const recommended = journey && retryRecommendation(journey, declinedQuotes);
  const autoRecovery = !!journey?.policy.auto_rebook_on_confirmed_driver_cancel && journey.policy.max_recovery_attempts > 0;
  const canBook = journey?.state === 'WAITING_FOR_RIDE' && !journey.booking_uncertain && !journey.active_ride_id;
  const listedQuotes = journey?.quotes.filter((quote) => quote.quote_id !== recommended?.quote_id) ?? [];
  const allOverBudget = !!journey?.quotes.length && journey.quotes.every((quote) => !isQuoteWithinPolicy(quote, journey.policy));
  const demo = journey && journey.scenario !== 'S01' && searchParams.get('scenario') === journey.scenario;
  const editTrip = journey
    ? `/book?${new URLSearchParams({ edit: journey.id, ...(demo ? { scenario: journey.scenario } : {}) })}`
    : '/book';

  const handleConfirmBooking = async () => {
    if (inFlight.current || !journey || blocked) return;
    const request = attempt ?? (canBook && recommended ? {
      journeyId: journey.id,
      quoteId: recommended.quote_id,
      version: journey.version,
      key: crypto.randomUUID(),
    } : null);
    if (!request) return;
    inFlight.current = true;
    setBookingError(null);
    setHasOtherRide(false);
    setRefreshQuotes(false);
    setBookingConfirmed(false);
    setIsBooking(true);
    setBookingHandoff(true);
    router.prefetch(`/journey/${encodeURIComponent(request.journeyId)}`);
    const started = performance.now();
    const minDuration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1_000;
    const bookingUrl = window.location.href;
    let handoff: string | undefined;
    let startScenarioPlayback = false;
    const acceptSnapshot = (snapshot: Journey) => {
      if (snapshot?.id !== request.journeyId || typeof snapshot.version !== 'number' ||
          typeof snapshot.booking_uncertain !== 'boolean' || typeof snapshot.state !== 'string' ||
          !Array.isArray(snapshot.quotes)) return false;
      cache.setQueryData(['journey', request.journeyId], snapshot);
      if (hasConfirmedRide(snapshot, request.quoteId)) {
        rememberRide(snapshot.id);
        handoff = `/journey/${encodeURIComponent(snapshot.id)}`;
        startScenarioPlayback = !!demo;
        setBookingConfirmed(true);
        setPendingAttempt(null);
        return true;
      }
      if (snapshot.booking_uncertain || snapshot.state === 'RECONCILING') {
        rememberRide(snapshot.id);
        handoff = `/journey/${encodeURIComponent(snapshot.id)}`;
        startScenarioPlayback = !!demo;
        setBookingError('The provider has yet to confirm the booking.');
        setPendingAttempt(null);
        return true;
      }
      if (snapshot.state !== 'WAITING_FOR_RIDE' || snapshot.active_ride_id) {
        setBookingError('The journey changed. Open tracking for the current ride status.');
        setPendingAttempt(null);
        return true;
      }
      return false;
    };

    try {
      if (attempt) {
        const latest = await api.journey(request.journeyId);
        if (acceptSnapshot(latest)) return;
        if (request.providerUncertain) {
          setBookingError('The provider has yet to confirm the original request. Check again later.');
          return;
        }
        if (!retryReady) {
          setRetryReady(true);
          setBookingError('No booking is confirmed. You can retry the original request.');
          return;
        }
      }
      setRetryReady(false);
      const updated = await api.book(request.journeyId, request.quoteId, request.version, request.key);
      if (acceptSnapshot(updated)) return;
      setPendingAttempt(request);
      setBookingError('The booking outcome is unknown. Check status before continuing.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'JOURNEY_NOT_OWNED') {
        setPendingAttempt(null);
        setBookingError(err.message);
        return;
      }
      setHasOtherRide(err instanceof ApiError && err.code === 'ACTIVE_RIDE_EXISTS');
      const ambiguous = !(err instanceof ApiError) || !err.status || err.status === 408 || err.status >= 500;
      const providerUncertain = request.providerUncertain ||
        (err instanceof ApiError && err.code === 'BOOKING_UNCONFIRMED');
      const catchingUp = err instanceof ApiError && err.code === 'PLAYBACK_CATCHING_UP';
      setRetryReady(catchingUp);
      setPendingAttempt(ambiguous || providerUncertain || catchingUp ? { ...request, providerUncertain } : null);
      const declinedByProvider = err instanceof ApiError && err.code === 'BOOKING_FAILED';
      const invalidQuote = declinedByProvider || (err instanceof ApiError && ['QUOTE_EXPIRED', 'QUOTE_NOT_FOUND'].includes(err.code));
      const excluded = [...declinedQuotes, request.quoteId];
      if (declinedByProvider) setDeclined({ journeyId: request.journeyId, quoteIds: excluded });
      setRefreshQuotes(invalidQuote);
      setBookingError(declinedByProvider ? 'The provider declined your booking. You have no confirmed ride.'
        : invalidQuote ? 'This offer could not be confirmed. Review the trip to get fresh estimates.'
        : ambiguous || providerUncertain
        ? 'The booking outcome is unknown. Check status before continuing.'
        : err.message);
      try {
        const latest = await api.journey(request.journeyId);
        if (!acceptSnapshot(latest) && declinedByProvider && retryRecommendation(latest, excluded)) {
          setRefreshQuotes(false);
          setBookingError('The provider declined your booking. Review the next eligible ride below and book it if it works for you.');
        }
      } catch {
        // Retain the original request so any transport retry uses the same idempotency key.
      }
    } finally {
      if (handoff && window.location.href === bookingUrl) {
        if (startScenarioPlayback) {
          for (let retries = 0; window.location.href === bookingUrl; retries += 1) {
            try {
              await api.setPlaybackSpeed(request.journeyId, 20);
              break;
            } catch (error) {
              if (error instanceof ApiError && error.code === 'JOURNEY_NOT_OWNED') {
                handoff = undefined;
                setBookingError(error.message);
                break;
              }
              // If playback is unavailable, tracking still opens for the booked ride.
              if (!(error instanceof ApiError) || error.code !== 'PLAYBACK_CATCHING_UP' || retries === 5) break;
              await new Promise<void>(resolve => window.setTimeout(resolve, 1500));
            }
          }
        }
        const remaining = minDuration - (performance.now() - started);
        if (remaining > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, remaining));
        if (handoff && window.location.href === bookingUrl) router.replace(handoff);
      }
      inFlight.current = false;
      setIsBooking(false);
      setBookingHandoff(false);
    }
  };

  // Early return for missing journey ID or failed load
  if (!queryJourneyId || (!isLoading && !journey)) {
    return (
      <div className="min-h-screen bg-[#fff9f0] text-[#171b37] px-4 py-8 sm:py-12 flex items-center justify-center">
        <div className="mx-auto max-w-md w-full rounded-3xl bg-[#edf1ff] border border-[#d9dbe7] p-8 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#a42644]/15 text-[#a42644] border border-[#a42644]/30">
            <AlertCircle className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-[#171b37] mb-2">
            {queryJourneyId ? 'Could not load this journey' : 'Choose a trip first'}
          </h2>
          <p className="text-sm text-[#475673] mb-6 leading-relaxed">
            {queryJourneyId ? error?.message : 'Choose a pickup and destination to find a ride.'}
          </p>
          {queryJourneyId && <Button onClick={() => refetch()} loading={isFetching} fullWidth className="mb-3">Try again</Button>}
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => router.push('/book')}
            className="!bg-[#173ed7] !text-white !rounded-2xl font-black shadow-[0_0_24px_rgba(39,59,119,0.12)] hover:brightness-105"
          >
            Go to Booking Form
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl pb-10 max-sm:pb-5">
      {isBooking && journey && <BookingProgress pickup={journey.pickup.label} dropoff={journey.dropoff.label} confirmed={bookingConfirmed} />}
      <header className="mb-5 space-y-3 max-sm:mb-3">
        <button
          type="button"
          data-help="edit-trip"
          onClick={() => router.push(editTrip)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg text-sm font-bold text-[#475673] hover:text-[#171b37] focus-visible:outline-2 focus-visible:outline-[#B9FF45]"
        >
          <ArrowLeft size={17} aria-hidden="true" /> Edit trip
        </button>
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#173ed7]">Step 2 of 2 · Simulated booking</p>
          <h1 className="text-3xl font-black tracking-tight sm:text-5xl">{canBook ? 'Review your ride' : 'Your ride'}</h1>
          {demo && <p className="mt-2 text-sm text-[#475673]">This practice ride runs at 20× after booking.</p>}
        </div>
        {journey && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#d9dbe7] bg-[#edf1ff] p-3.5 text-sm">
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
              <MapPin size={16} className="shrink-0 text-[#173ed7]" aria-hidden="true" />
              {journey.pickup.label} <span aria-hidden="true">→</span> {journey.dropoff.label}
            </span>
          </div>
        )}
      </header>

      <div className={`grid min-w-0 items-start gap-3 sm:gap-5 ${canBook && listedQuotes.length > 0 ? 'lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)]' : ''}`}>
        {isLoading && <p role="status" className="rounded-2xl border border-[#d9dbe7] p-5 text-[#475673]">Checking simulated fares and pickup times…</p>}

        {journey && (
          <section aria-labelledby="ride-choice" id="book-recommendation" className="min-w-0 scroll-mt-24 rounded-3xl border border-[#173ed7]/40 bg-white p-5 max-sm:border-[#d9e0f6] max-sm:p-4 max-sm:shadow-[0_8px_24px_#171b370a] sm:p-7">
            {bookingError && <div ref={errorNotice} role="alert" className="mb-4 flex scroll-mt-24 items-start gap-2 rounded-xl border border-[#e5acb9] bg-[#fff2f4] p-3 text-sm font-semibold text-[#86213b]">
              <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
              <div>
                <p>{bookingError}</p>
                {hasOtherRide && <Link href="/trips" className="mt-1 inline-block font-bold text-[#173ed7] underline">View your rides</Link>}
              </div>
            </div>}
            {canBook && recommended ? (
              <>
                <h2 id="ride-choice" className="flex items-center gap-2 text-lg font-bold max-sm:text-[#173ed7]">
                  <Sparkles size={18} aria-hidden="true" /> Recommended ride
                </h2>
                <p className="mt-2 text-sm text-[#475673]"><strong className="text-[#171b37]">{providerName[recommended.provider]}</strong> · Lowest eligible fare within your ₹{journey.policy.max_total_fare_inr.toLocaleString('en-IN')} limit.</p>
                {journey.quotes.length > 1 && <p className="mt-1 text-xs font-semibold text-[#475673]">Compared {journey.quotes.length} provider estimates.</p>}
                <dl className="my-4 grid grid-cols-2 divide-x divide-[#6174a3] rounded-2xl bg-[#111a42] px-3 py-3 sm:px-5 sm:py-4">
                  <div className="min-w-0 pr-2">
                    <dt className="text-xs font-semibold text-[#e4eaff] sm:text-sm">Pickup in</dt>
                    <dd className="mt-1 break-words text-2xl font-black !text-[#ffcbab] sm:text-3xl">{Math.max(1, Math.ceil(recommended.pickup_eta_sec / 60))} min</dd>
                  </div>
                  <div className="min-w-0 pl-3 sm:pl-5">
                    <dt className="text-xs font-semibold text-[#e4eaff] sm:text-sm">Estimated fare</dt>
                    <dd className="mt-1 break-words text-2xl font-black !text-white sm:text-3xl">₹{recommended.estimated_fare_inr.toLocaleString('en-IN')}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <div className="mb-4">
                <h2 id="ride-choice" className="text-xl font-black">
                  {canBook ? allOverBudget ? 'No rides within your budget' : 'No recommended ride available' : 'Check your journey status'}
                </h2>
                <p className="mt-1 text-sm text-[#475673]">
                  {canBook ? allOverBudget ? `Every estimate is above your ₹${journey.policy.max_total_fare_inr.toLocaleString('en-IN')} max fare.` : 'Try again to check for a ride.' : 'Open tracking for the latest provider status.'}
                </p>
              </div>
            )}

            {canBook && recommended && !attempt && !refreshQuotes && (
              <div id="booking-recovery-policy" className="mb-3 rounded-xl border border-[#cdd9fc] bg-[#f4f6ff] p-3 text-sm text-[#36415f]">
                <p className="font-bold text-[#171b37]">{autoRecovery ? 'Auto-rebooking is on for confirmed driver cancellations.' : 'Auto-rebooking is off.'}</p>
                {autoRecovery && <p className="mt-1">By selecting Book, you allow RIDE &amp; SEEK to automatically book an eligible replacement within your ₹{journey.policy.max_total_fare_inr.toLocaleString('en-IN')} max fare if your driver cancels.</p>}
                <p className="mt-1">If the driver stops moving, we’ll ask before switching.</p>
              </div>
            )}
            <Button
              variant="primary"
              size="lg"
              fullWidth
              data-help={canBook && recommended && !refreshQuotes && !attempt ? 'book-ride' : undefined}
              aria-describedby={canBook && recommended && !refreshQuotes && !attempt ? 'booking-recovery-policy' : undefined}
              loading={isBooking}
              loadingText="Confirming simulated ride…"
              disabled={canBook && !attempt && (isFetching || (!!recommended && !!error))}
              onClick={() => {
                if (refreshQuotes) router.push(editTrip);
                else if (attempt || (canBook && recommended)) void handleConfirmBooking();
                else if (canBook && allOverBudget) router.push(editTrip);
                else if (canBook) void refetch();
                else router.push(`/journey/${journey.id}`);
              }}
              rightIcon={<ArrowRight size={18} aria-hidden="true" />}
            >
              {refreshQuotes ? 'Review trip details' : attempt ? (retryReady ? 'Retry original request' : 'Check booking status') : !canBook ? 'Open journey tracking' : recommended ? 'Book' : allOverBudget ? 'Edit max fare' : 'Try again'}
            </Button>
          </section>
        )}

        {journey && canBook && listedQuotes.length > 0 && (
          <section aria-labelledby="provider-estimates" className="min-w-0 rounded-3xl border border-[#d9e0f6] bg-[#fffdf8] p-4 sm:p-6">
            <h2 id="provider-estimates" className="text-base font-extrabold text-[#171b37]">{recommended ? 'Other provider estimates' : 'Provider estimates'}</h2>
            <ul className="mt-2 divide-y divide-[#d9e0f6]">
              {listedQuotes.map((quote) => (
                <li key={quote.quote_id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-3 text-sm sm:gap-x-6">
                  <span className="font-bold text-[#171b37]">
                    {providerName[quote.provider]}
                    {declinedQuotes.includes(quote.quote_id) ? <span className="block text-xs font-medium text-[#86213b]">Booking declined</span> :
                      isQuoteExpired(quote, Date.parse(journey.simulated_time)) ? <span className="block text-xs font-medium text-[#475673]">Expired</span> :
                      !isQuoteWithinPolicy(quote, journey.policy) && <span className="block text-xs font-medium text-[#8c3651]">Above max fare</span>}
                  </span>
                  <span className="text-[#475673]">{Math.max(1, Math.ceil(quote.pickup_eta_sec / 60))} min pickup</span>
                  <span className="text-right font-bold tabular-nums text-[#171b37]">₹{quote.estimated_fare_inr.toLocaleString('en-IN')}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

export default CompareScreen;
