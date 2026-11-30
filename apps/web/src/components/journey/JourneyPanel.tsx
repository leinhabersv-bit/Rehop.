'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertCircle, CarFront, Check, MapPin, ShieldCheck } from 'lucide-react';
import { api, ApiError, type PracticeAction } from '@/lib/api/client';
import { providerName, type Event, type Journey } from '@/types';
import { useJourneyEvents, type Connection } from '@/hooks/useJourneyEvents';
import { TripRoute } from '@/components/booking/TripRoute';
import SwitchReview from './SwitchReview';
import PickupApproach from './PickupApproach';
import { useActiveRide } from './ActiveRide';
import DestinationTracking, { TripCompleted, useDestinationProgress } from './DestinationTracking';
import { pickupActivity } from './pickup-activity';
import { DriverMessageCard } from './DriverMessageCard';
import styles from './journey.module.css';

const finished = new Set(['PICKUP_CONFIRMED', 'EXHAUSTED', 'USER_CANCELLED']);
const journeyLabels: Record<string, string> = {
  WAITING_FOR_RIDE: 'Waiting for booking',
  MONITORING: 'Monitoring pickup',
  AWAITING_APPROVAL: 'Approval needed',
  RECOVERING: 'Finding a replacement',
  RECONCILING: 'Verifying provider status',
  PICKUP_CONFIRMED: 'Pickup confirmed',
  EXHAUSTED: 'Recovery ended',
  USER_CANCELLED: 'Journey stopped',
};
const rideLabels: Record<string, string> = {
  CONFIRMED: 'Booking accepted',
  DRIVER_EN_ROUTE: 'Driver approaching',
  DRIVER_ARRIVED: 'Driver arrived',
  IN_PROGRESS: 'Passenger boarded',
};
const pickupSteps = [
  { label: 'On the way', Icon: CarFront },
  { label: 'At pickup', Icon: MapPin },
  { label: 'Boarded', Icon: Check },
];
const connectionLabels: Record<Connection, string> = {
  connecting: 'Connecting to live updates',
  live: 'Live updates',
  replaying: 'Reconnecting · checking for updates',
  offline: 'Updates interrupted · reconnecting',
};
const recoveryEvents = new Set([
  'APPROVAL_REQUIRED', 'QUOTE_REFRESH_FAILED', 'RECOVERY_SUCCEEDED', 'REPLACEMENT_QUOTE_LOST',
  'RECOVERY_EXHAUSTED', 'RECOVERY_BLOCKED', 'SWITCH_REJECTED',
]);
const readable = (value: string) => value.replaceAll('_', ' ').toLowerCase();
const minutes = (seconds: number) => Math.ceil(seconds / 60);

function recoveryStatus(journey: Journey, event?: Event): string | null {
  if (journey.state === 'PICKUP_CONFIRMED') return 'Passenger boarded. Recovery has stopped.';
  if (journey.state === 'USER_CANCELLED') return 'Journey stopped. No further recovery actions will run.';
  if (journey.state === 'EXHAUSTED') {
    if (event?.type === 'REPLACEMENT_QUOTE_LOST') {
      return 'The original cancellation was confirmed, then the replacement quote became unavailable. You have no confirmed ride.';
    }
    if (event?.type === 'SWITCH_REJECTED') return 'You declined the backup. You have no confirmed ride.';
    if (event?.payload.original_cancellation_confirmed === true) {
      return 'The original cancellation was confirmed. The replacement booking failed, so you have no confirmed ride.';
    }
    if (event?.type === 'RECOVERY_EXHAUSTED') {
      const reason = event.payload.reason;
      if (reason === 'RIDER_DECLINED_REPLACEMENT') {
        return 'You declined the backup. You have no confirmed ride.';
      }
      if (reason === 'NO_ELIGIBLE_BACKUP') {
        const alternatives = journey.quotes.filter(
          (quote) => quote.provider !== journey.last_ride?.provider,
        );
        if (
          alternatives.length > 0
          && alternatives.every((quote) => quote.estimated_fare_inr > journey.policy.max_total_fare_inr)
        ) {
          return `All available backup rides exceeded your ₹${journey.policy.max_total_fare_inr.toLocaleString('en-IN')} max fare. You have no confirmed ride.`;
        }
        return 'No eligible backup ride was available. You have no confirmed ride.';
      }
      if (reason === 'POLICY_FARE_LIMIT') {
        return `All available backup rides exceeded your ₹${journey.policy.max_total_fare_inr.toLocaleString('en-IN')} max fare. You have no confirmed ride.`;
      }
      if (reason === 'POLICY_RETRY_LIMIT') {
        return 'Recovery reached your attempt limit. You have no confirmed ride.';
      }
      if (reason === 'BOOKING_FAILED') {
        return 'The provider could not confirm a booking. You have no confirmed ride.';
      }
      if (reason === 'QUOTE_REFRESH_FAILED') {
        return 'The backup quote became unavailable on recheck. You have no confirmed ride.';
      }
    }
    return 'Recovery ended. You have no confirmed ride.';
  }
  if (
    journey.state === 'MONITORING'
    && event?.type === 'SWITCH_REJECTED'
    && journey.active_ride
    && !['DRIVER_ARRIVED', 'IN_PROGRESS'].includes(journey.active_ride.state)
  ) {
    return 'You chose to keep waiting. Your current ride remains active.';
  }
  if (event?.type === 'QUOTE_REFRESH_FAILED') {
    return journey.active_ride
      ? 'The backup became unavailable on recheck. Your original ride remains active.'
      : 'The backup became unavailable on recheck.';
  }
  if (event?.type === 'RECOVERY_BLOCKED' && event.payload.reason === 'CANCELLATION_FEE_LIMIT') {
    return 'The switch was blocked by the possible cancellation fee. Your original ride remains active.';
  }
  if (event?.type === 'RECOVERY_SUCCEEDED' && journey.active_ride?.ride_id === event.ride_id) {
    return `Replacement confirmed with ${providerName[journey.active_ride.provider]}. Tracking now follows this ride.`;
  }
  return null;
}

export default function JourneyPanel({ id }: { id: string }) {
  const { active, arrivals } = useActiveRide();
  const queryClient = useQueryClient();
  const queryKey = ['journey', id];
  const stream = useJourneyEvents(id, queryClient.getQueryData(queryKey) != null);
  const query = useQuery({
    queryKey,
    queryFn: () => api.journey(id),
    refetchInterval: stream.connection === 'live' ? false : 5000,
  });
  const [playbackState, setPlaybackState] = useState<{ playing: boolean; speed: 1 | 20 } | null>(null);
  const playback = useMutation({
    mutationFn: (speed: 1 | 20) => api.setPlaybackSpeed(id, speed),
    onSuccess: (result) => setPlaybackState(result),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const pause = useMutation({
    mutationFn: () => api.pause(id),
    onSuccess: (result) => setPlaybackState(result),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const playbackPending = playback.isPending || pause.isPending;
  const playbackError = playback.error ?? pause.error;
  const data = query.data;
  const { data: scenarios } = useQuery({
    queryKey: ['demo-scenarios'],
    queryFn: api.demoScenarios,
    enabled: !!data?.active_ride_id,
    staleTime: 60_000,
    retry: false,
  });
  const destination = useDestinationProgress(data?.state === 'PICKUP_CONFIRMED' ? data : undefined,
    data?.arrives_at ? Date.parse(data.arrives_at) : arrivals[id]);
  const [reviewed, setReviewed] = useState<Journey | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reviewCancel, setReviewCancel] = useState(false);
  const inFlight = useRef(false);
  const pickupHeading = useRef<HTMLHeadingElement>(null);
  const recoveryHeading = useRef<HTMLHeadingElement>(null);
  const cancellationNotice = useRef<HTMLDivElement>(null);
  const backupNotice = useRef<HTMLDivElement>(null);
  const activeBackupId = data?.active_ride_id && data.state === 'AWAITING_APPROVAL' &&
    !data.booking_uncertain ? data.pending_backup?.quote_id : undefined;
  useEffect(() => {
    if (activeBackupId) backupNotice.current?.scrollIntoView({ block: 'nearest' });
  }, [activeBackupId]);
  const cancelledRide = data?.last_ride?.state === 'DRIVER_CANCELLED' && data.state !== 'PICKUP_CONFIRMED'
    ? data.last_ride.ride_id : undefined;
  const cancellationOutcome = cancelledRide && (data?.active_ride_id ?? data?.state);
  useEffect(() => {
    if (cancellationOutcome) cancellationNotice.current?.scrollIntoView({ block: 'nearest' });
  }, [cancellationOutcome]);

  async function act(label: string, send: () => Promise<Journey>) {
    if (inFlight.current || query.isError) return;
    inFlight.current = true;
    setAction(label);
    setError('');
    try {
      const updated = await send();
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Journey>(queryKey, (current) =>
        current && current.version > updated.version ? current : updated);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'JOURNEY_NOT_OWNED') {
        setError(failure.message);
        return;
      }
      // A lost response may have followed a committed action. Read status without replaying the action.
      const result = await query.refetch();
      const detail = failure instanceof Error ? failure.message : 'Request failed.';
      if (failure instanceof ApiError && failure.code === 'STALE_JOURNEY_VERSION') {
        setError('The journey changed. Review the latest ride details before taking an action.');
      } else if (result.isError) {
        setError(`${detail} RIDE & SEEK could not verify the current journey status. Refresh status before taking another action.`);
      } else if (failure instanceof ApiError && (
        ['NETWORK_ERROR', 'TIMEOUT', 'PARSE_ERROR'].includes(failure.code) || failure.code.startsWith('HTTP_5')
      )) {
        setError('The action response was interrupted. The latest verified status is shown below.');
      } else {
        setError(detail);
      }
    } finally {
      inFlight.current = false;
      setAction(null);
    }
  }

  if (!data) {
    return (
      <section className="panel stack">
        <h1>Your pickup</h1>
        {query.error ? (
          <>
            <p role="alert">{query.error.message}</p>
            <div className="button-row">
              <button className="btn secondary" onClick={() => void query.refetch()} disabled={query.isFetching}>Retry connection</button>
              {!active && <Link className="btn ghost" href="/trips">Your rides</Link>}
            </div>
          </>
        ) : <p role="status">Loading your ride…</p>}
      </section>
    );
  }

  const ride = data.active_ride;
  const risk = data.risk;
  const done = finished.has(data.state);
  const boarded = data.state === 'PICKUP_CONFIRMED';
  const reconciliation = stream.events.findLast(event =>
    event.type === 'RECONCILIATION_REQUIRED' || event.type === 'RECONCILED');
  const awaitingSnapshot = reconciliation !== undefined && reconciliation.seq > data.last_event_seq;
  const reconciling = data.state === 'RECONCILING' || data.booking_uncertain || awaitingSnapshot;
  const reconciliationStep = reconciliation?.payload.step;
  const reconciliationMessage = reconciliation?.type === 'RECONCILED' ? null :
    reconciliation?.payload.reason === 'VERIFICATION_REQUIRED'
      ? 'We couldn’t confirm automatically. Please check before booking again.'
      : reconciliationStep === 'switch_cancel'
        ? 'Checking whether the original cancellation was confirmed before booking your replacement…'
        : reconciliationStep === 'user_cancel'
          ? 'Checking whether your cancellation was confirmed…'
          : reconciliationStep === 'replacement'
            ? 'Checking whether your replacement booking went through…'
            : 'Checking whether your booking went through…';
  const canBook = data.state === 'WAITING_FOR_RIDE' && !reconciling;
  const canAct = !action && !query.isError && !done && !reconciling;
  const canApprove = canAct && data.state === 'AWAITING_APPROVAL' && data.pending_backup !== null;
  const canBoard = canAct && ride?.state === 'DRIVER_ARRIVED';
  const backup = data.state === 'AWAITING_APPROVAL' && !reconciling ? data.pending_backup : null;
  const replacementFailed = !ride && !reconciling && data.state === 'EXHAUSTED' &&
    data.last_ride?.state === 'RIDER_CANCELLED';
  const cancelledPickup = !ride && !reconciling && data.last_ride?.state === 'DRIVER_CANCELLED' &&
    (data.state === 'AWAITING_APPROVAL' || data.state === 'EXHAUSTED');
  const bookedQuote = data.quotes.find((quote) => quote.quote_id === ride?.quote_id);
  if (destination.arrived && !playbackPending) {
    return <TripCompleted journeyId={data.id} pickup={data.pickup} dropoff={data.dropoff} fare={bookedQuote?.estimated_fare_inr}
      route={destination.route.data} loading={destination.route.isPending && destination.route.isFetching}
      recovered={stream.events.some(event => event.type === 'RECOVERY_SUCCEEDED') || (data.recovery_attempts > 0 && data.last_ride !== null)} />;
  }

  const cancellationFee = data.cancellation_fee_notice?.potential_fee_upper_bound_inr ?? (
    bookedQuote ? Math.min(Math.ceil(bookedQuote.estimated_fare_inr / 10), 100) : null
  );
  const latestRecovery = stream.events.findLast((event) => recoveryEvents.has(event.type));
  const replacementAfterCancel = cancelledRide && ride && !reconciling;
  const currentRecoveryStatus = recoveryStatus(data, latestRecovery);
  const status = reconciling ? reconciliationMessage : replacementAfterCancel &&
    (!currentRecoveryStatus || latestRecovery?.type === 'RECOVERY_SUCCEEDED')
    ? `Your driver cancelled. Replacement confirmed with ${providerName[ride.provider]}. Tracking now follows this ride.`
    : currentRecoveryStatus;
  const { timeline, progress, stalled, startDistance, driverMessage } = pickupActivity(stream.events, ride);
  const showRecovery = !cancelledPickup && !replacementFailed;
  const positionStalled = stalled && risk?.band !== 'UNKNOWN' && !query.isError;
  const pickupStatus = ride && (data.state === 'MONITORING' || data.state === 'AWAITING_APPROVAL')
    ? positionStalled ? 'Driver paused' : rideLabels[ride.state] ?? readable(ride.state)
    : journeyLabels[data.state] ?? readable(data.state);
  const pickupStep = ride?.state === 'IN_PROGRESS' || data.state === 'PICKUP_CONFIRMED' ? 2
    : ride?.state === 'DRIVER_ARRIVED' ? 1 : 0;
  const playbackLabel = boarded ? 'Simulated trip speed' : 'Simulated pickup speed';
  const paused = !boarded && (playbackState?.playing === false || playback.data?.playing === false);
  const speed = boarded ? data.destination_speed ?? 20 : paused ? undefined : playbackState?.speed ?? playback.data?.speed;
  const practiceAvailable = !!ride && scenarios?.some(scenario => scenario.id === 'S13');
  const canPractice = practiceAvailable && (boarded || data.state === 'MONITORING');
  const applyPractice = (kind: PracticeAction, message: string) => {
    if (ride && canPractice) void act(message, () => api.practice(id, ride.ride_id, kind));
  };
  const speedControls = (
    <section aria-label={playbackLabel} className="mb-4 grid gap-2 rounded-xl border border-white/20 bg-white/10 p-3">
      {!boarded && practiceAvailable && (
        <section aria-labelledby="pickup-problem-title" className="mb-1 grid gap-2 rounded-xl bg-[#f0edff] p-3 text-[#382b70]">
          <h3 id="pickup-problem-title" className="text-sm font-extrabold !text-[#382b70]">Simulate a pickup problem</h3>
          <p className="text-xs leading-relaxed">
            {canPractice ? 'Start with a stopped driver to see how pickup protection responds.' : 'Resolve the current backup offer before trying another problem.'}
          </p>
          <div data-help="simulate" className="grid gap-2 sm:grid-cols-2">
            <button type="button" className="min-h-11 min-w-0 rounded-xl bg-[#563580] px-2 py-2 text-xs font-bold text-white hover:bg-[#382b70] disabled:opacity-55 sm:text-sm"
              disabled={!canPractice || !!action || playbackPending || query.isError}
              onClick={() => applyPractice('stall', 'Simulating a stalled driver…')}>Driver stops moving</button>
            <button type="button" className="min-h-11 min-w-0 rounded-xl border border-[#b8a8e2] bg-white px-2 py-2 text-xs font-bold text-[#382b70] hover:bg-[#fff9f0] disabled:opacity-55 sm:text-sm"
              disabled={!canPractice || !!action || playbackPending || query.isError}
              onClick={() => applyPractice('driver_cancel', 'Simulating driver cancellation…')}>Driver cancels</button>
            <button type="button" className="min-h-11 min-w-0 rounded-xl border border-[#b8a8e2] bg-white px-2 py-2 text-xs font-bold text-[#382b70] hover:bg-[#fff9f0] disabled:opacity-55 sm:col-span-2 sm:text-sm"
              disabled={!canPractice || !!action || playbackPending || query.isError}
              onClick={() => void act('Simulating driver cancellation request…', () => api.driverMessage(id, 'Please cancel kar do, I am not coming.'))}>Driver asks to cancel</button>
          </div>
        </section>
      )}
      <p className="text-sm font-bold">{playbackLabel}</p>
      <div data-help="speed" className="grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap">
        <button type="button" aria-label={`Fast-forward ${boarded ? 'trip' : 'pickup'} · 20×`} aria-pressed={!paused && speed === 20}
          className="btn secondary !min-h-11 !px-2 !py-2 !text-xs sm:!px-4 sm:!text-sm"
          disabled={!!action || query.isError || playbackPending} onClick={() => { pause.reset(); playback.mutate(20); }}>Fast-forward · 20×</button>
        <button type="button" aria-pressed={!paused && speed === 1} className="btn secondary !min-h-11 !px-2 !py-2 !text-xs sm:!px-4 sm:!text-sm"
          disabled={!!action || query.isError || playbackPending} onClick={() => { pause.reset(); playback.mutate(1); }}>Normal speed</button>
        {!boarded && (
          <button type="button" aria-pressed={paused} className="btn secondary col-span-2 !min-h-11 !px-2 !py-2 !text-xs sm:col-span-1 sm:w-auto sm:!px-4 sm:!text-sm"
            disabled={!!action || query.isError || playbackPending} onClick={() => { playback.reset(); pause.mutate(); }}>Pause</button>
        )}
      </div>
      <p role="status" className="text-sm text-[#e4eaff]">
        {playbackPending ? (pause.isPending ? 'Pausing pickup…' : 'Changing playback speed…') : playbackError ?
          (playbackError instanceof ApiError && ['PLAYBACK_CATCHING_UP', 'JOURNEY_NOT_OWNED'].includes(playbackError.code)
            ? playbackError.message : 'Couldn’t change playback speed. Try again.') :
          paused ? 'Pickup paused. Choose 1× or 20× to resume.' :
          speed ? `${boarded ? 'Trip' : 'Pickup'} running at ${speed}×.` : 'Speeds up pickup. Confirm boarding when you’re in.'}
      </p>
      {canPractice && (
        <div className="mt-1 grid gap-2 border-t border-white/20 pt-3">
          <button data-help="skip-ride" type="button" className="btn secondary !min-h-11" disabled={!!action || playbackPending || query.isError}
            onClick={() => applyPractice(boarded ? 'dropoff' : 'pickup', boarded ? 'Going to drop-off…' : 'Bringing the driver to pickup…')}>
            {boarded ? 'Skip to drop-off' : 'Skip to pickup'}
          </button>
        </div>
      )}
    </section>
  );

  const recoveryFirst = showRecovery && !boarded && (reconciling || !!(backup && ride) ||
    !!replacementAfterCancel || latestRecovery?.type === 'RECOVERY_SUCCEEDED');
  const pickupGain = backup && ride ? Math.floor((ride.eta_sec - backup.pickup_eta_sec) / 60) : 0;
  const recoveryPanel = (showRecovery || driverMessage) && <section className={`panel stack ${styles.card}`} aria-labelledby="recovery-title">
    <div className={styles.cardHeading}>
      <h2 ref={recoveryHeading} id="recovery-title" tabIndex={-1}><ShieldCheck size={20} aria-hidden="true" /> Pickup protection</h2>
      {showRecovery && risk && !done && !reconciling && <span className={`badge ${risk.band === 'HIGH' ? 'high' : risk.band === 'LOW' ? 'low' : ''}`}>{readable(risk.band)} risk</span>}
    </div>
    {showRecovery && status && <div ref={cancelledRide ? cancellationNotice : undefined} className={`scroll-mt-24 ${done || reconciling ? 'inline-note' : styles.recoveryNotice}`} role="status">{status}</div>}
    {showRecovery && backup && ride && (
      <div ref={backupNotice} className={`stack scroll-mt-24 ${styles.backup}`}>
        <div role="status">
          <h3 className="text-lg font-extrabold">Backup ride available</h3>
          <p className="mt-1 text-sm font-semibold">
            {positionStalled ? 'Your driver hasn’t moved. ' : ''}
            We recommend switching to {providerName[backup.provider]}. Your approval is required.
          </p>
          {pickupGain > 0 && <p className="text-sm font-bold text-[#173ed7]">
            Estimated pickup is {pickupGain} {pickupGain === 1 ? 'minute' : 'minutes'} sooner.
          </p>}
        </div>
        <dl className={styles.options}>
          <div>
            <dt>Current · {providerName[ride.provider]}</dt>
            <dd>{bookedQuote && `₹${bookedQuote.estimated_fare_inr} estimated · `}{minutes(ride.eta_sec)} min to pickup</dd>
          </div>
          <div>
            <dt>Backup · {providerName[backup.provider]}</dt>
            <dd>₹{backup.estimated_fare_inr} estimated · {minutes(backup.pickup_eta_sec)} min to pickup</dd>
          </div>
        </dl>
        {data.cancellation_fee_notice && <p className={styles.warning}>Possible fee if you switch · Up to ₹{data.cancellation_fee_notice.potential_fee_upper_bound_inr}</p>}
        <div className="button-row">
          <button id="review-switch" className="btn scroll-mt-24" disabled={!canApprove} onClick={() => setReviewed(data)}>Review switch &amp; fee</button>
          <button className="btn ghost" disabled={!canApprove} onClick={() => void act('Recording your choice…', () => api.approve(id, false, data.version))}>Keep waiting</button>
        </div>
        <p className="helper">Your current ride stays active while you decide. Ride &amp; Seek rechecks the backup before switching.</p>
      </div>
    )}
    {driverMessage && <DriverMessageCard message={driverMessage} />}
    {showRecovery && risk && risk.band !== 'LOW' && !done && !reconciling && (
      <div className="inline-note">
        <strong>{risk.band === 'UNKNOWN' ? 'Pickup risk is uncertain' : `Pickup risk ${risk.score_0_100}/100`}</strong>
        <p>{risk.explanation}</p>
      </div>
    )}
    {showRecovery && (!risk || risk.band === 'LOW') && !status && <p className="muted">{ride ? 'Watching for pickup delays and driver cancellations.' : 'Pickup monitoring begins when a provider confirms a ride.'}</p>}
    {showRecovery && action && <p role="status" className="helper">{action}</p>}
    {showRecovery && error && <p role="alert" className="error">{error}</p>}
  </section>;

  return (
    <>
      {reviewed && !reconciling && (
        <SwitchReview
          reviewed={reviewed}
          current={data}
          available={canApprove}
          onClose={() => setReviewed(null)}
          onApprove={() => {
            if (!canApprove) return;
            setReviewed(null);
            requestAnimationFrame(() => (cancelledPickup ? pickupHeading : recoveryHeading).current?.focus());
            void act('Checking backup and provider status…', () => api.approve(id, true, reviewed.version));
          }}
        />
      )}
      <header className={styles.heading}>
        <div>
          {!active && <Link href="/trips" className="text-sm font-bold text-[#173ed7]">← Your rides</Link>}
          <h1 className="mt-3">{boarded ? 'You’re on your way' : 'Your pickup'}</h1>
          <p className="lead">{data.pickup.label} → {data.dropoff.label}</p>
        </div>
      </header>
      {query.isError && (
        <div className={`error ${styles.notice}`} role="alert">
          <p>The latest status is unavailable. Showing the last verified snapshot.</p>
          <button className="btn secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh status</button>
        </div>
      )}
      {recoveryFirst && <div className="mb-4 sm:mb-5">{recoveryPanel}</div>}
      <div className={styles.columns}>
          <section className={styles.pickupCard} aria-labelledby="progress-title">
            <div className={styles.pickupHeader}>
              <h2 ref={pickupHeading} id="progress-title" tabIndex={-1}>{boarded ? 'Trip progress' : 'Pickup status'}</h2>
              <p role="status" className={styles.connection} data-live={stream.connection === 'live'}>{connectionLabels[stream.connection]}</p>
            </div>
            {replacementFailed ? (
              <>
                <div role="status" className="grid gap-2">
                  <p className={styles.pickupStatus}>We couldn’t book a replacement</p>
                  <p>Your original ride was cancelled. You have no confirmed ride.</p>
                </div>
                <div className="button-row">
                  <Link href={`/book?edit=${encodeURIComponent(id)}`} className="btn">Get a new ride</Link>
                </div>
              </>
            ) : cancelledPickup ? (
              <>
                <div ref={cancellationNotice} role="status" className="grid scroll-mt-24 gap-2 rounded-xl border border-[#ffb6a5] bg-[#4d2842] p-3 text-[#fff3e8]">
                  <p className={`flex items-start gap-2 ${styles.pickupStatus}`}><AlertCircle size={22} className="mt-0.5 shrink-0" aria-hidden="true" />Your driver cancelled</p>
                  {backup ? (
                    <p>Review the replacement to continue. Auto-rebooking is off.</p>
                  ) : <p>{status ?? 'You have no confirmed ride.'}</p>}
                </div>
                {backup ? (
                  <>
                    <p><strong>{providerName[backup.provider]}</strong> · ₹{backup.estimated_fare_inr} estimated · {minutes(backup.pickup_eta_sec)} min to pickup</p>
                    <div className="button-row">
                      <button id="review-replacement" className="btn scroll-mt-24" disabled={!canApprove} onClick={() => setReviewed(data)}>Review replacement</button>
                      <button className="btn secondary" disabled={!canApprove} onClick={() => void act('Recording your choice…', () => api.approve(id, false, data.version))}>Decline backup</button>
                    </div>
                  </>
                ) : <div className="button-row">
                  <Link href={`/book?edit=${encodeURIComponent(id)}`} className="btn">Get a new ride</Link>
                </div>}
                {action && <p role="status">{action}</p>}
                {error && <p role="alert" className="error">{error}</p>}
              </>
            ) : (
              <>
                <p className={styles.pickupStatus}>{pickupStatus}</p>
                {(data.state === 'EXHAUSTED' || data.state === 'USER_CANCELLED') && (
                  <div className="button-row">
                    <Link
                      href={data.state === 'EXHAUSTED' ? `/book?edit=${encodeURIComponent(id)}` : '/book'}
                      className="btn"
                    >
                      {data.state === 'EXHAUSTED' ? 'Get a new ride' : 'Plan a new ride'}
                    </Link>
                  </div>
                )}
              </>
            )}
            {ride?.state === 'DRIVER_ARRIVED' && !done && <div className="button-row">
              <button id="confirm-boarding" className="btn scroll-mt-24" disabled={!canBoard} onClick={() => void act('Confirming boarding…', () => api.confirmPickup(id, data.version))}>Confirm boarding</button>
            </div>}
            {boarded ? <DestinationTracking pickup={data.pickup} dropoff={data.dropoff} progress={destination}
              controls={(data.arrives_at || (practiceAvailable && data.boarded_at)) && speedControls} /> : ride && (
              <>
                <div className={styles.pickupTracking}>
                  <dl data-help="pickup-eta" className={styles.stats}>
                    <div><dt>Driver to pickup</dt><dd>{
                      ride.state === 'DRIVER_ARRIVED' ? 'At pickup' :
                      ride.state === 'IN_PROGRESS' ? 'Boarded' :
                      ride.state === 'DRIVER_EN_ROUTE' || ride.state === 'CONFIRMED' ? `${Math.max(1, minutes(ride.eta_sec))} min` : '—'
                    }</dd></div>
                    <div><dt>Distance to pickup</dt><dd>{`${(ride.distance_to_pickup_m / 1000).toFixed(1)} km`}</dd></div>
                  </dl>
                  {ride.state === 'DRIVER_EN_ROUTE' && !done && !reconciling && speedControls}
                  <PickupApproach key={ride.ride_id} pickup={data.pickup} dropoff={data.dropoff}
                    startDistance={startDistance} distance={`${(ride.distance_to_pickup_m / 1000).toFixed(1)} km`}
                    progress={progress} stalled={positionStalled} status={pickupStatus} />
                </div>
                <ol className={styles.pickupSteps} aria-label="Pickup progress">
                  {pickupSteps.map(({ label, Icon }, index) => (
                    <li key={label} aria-current={index === pickupStep ? 'step' : undefined} data-reached={index <= pickupStep}>
                      <span className={styles.stepIcon}><Icon size={16} aria-hidden="true" /></span>
                      {label}
                    </li>
                  ))}
                </ol>
                <p className={styles.driver}>
                  <strong>{providerName[ride.provider]}</strong>
                  <span>{risk?.band === 'UNKNOWN' || reconciling || query.isError ? 'Last reported pickup estimate' : 'Simulated pickup estimate'}</span>
                </p>
              </>
            )}
            {canBook && <div className="button-row"><Link href={`/compare?journey=${encodeURIComponent(id)}`} className="btn">Review ride</Link></div>}
          </section>

        <div className={styles.trackColumn}>
          {!recoveryFirst && recoveryPanel}

          {canAct && ride && (
            <section aria-label="Manage ride" className="rounded-2xl border border-[#d9dce9] bg-[#fffdf8] p-4">
              {reviewCancel ? <>
                <p className="mb-3 text-sm font-bold">Cancel this ride?</p>
                {cancellationFee !== null && cancellationFee > 0 && (
                  <p className={`${styles.warning} mb-3`}>A simulated cancellation fee of up to ₹{cancellationFee} may apply. The amount depends on the reason and provider.</p>
                )}
                <div className="button-row">
                  <button type="button" className="btn danger" onClick={() => {
                    setReviewCancel(false);
                    void act('Cancelling your ride…', () => api.cancel(id, data.version));
                  }}>Confirm cancellation</button>
                  <button type="button" className="btn ghost" onClick={() => setReviewCancel(false)}>Keep ride</button>
                </div>
              </> : <button type="button" className="btn ghost" onClick={() => setReviewCancel(true)}>Cancel ride</button>}
            </section>
          )}

          <aside className={`panel stack ${styles.card}`} aria-labelledby="ride-activity">
            <div className={styles.cardHeading}>
              <h2 id="ride-activity"><Activity size={20} aria-hidden="true" /> Ride activity</h2>
            </div>
            {timeline.length ? (
              <ol className={styles.timeline} aria-label="Simulated time since booking, newest first">
                {timeline.slice().reverse().map((event) => (
                  <li key={event.seq}>
                    <span className={styles.elapsed}>{event.elapsed}</span>
                    <span>{event.label}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="muted">Journey updates will appear here.</p>}
          </aside>
        </div>
        {!boarded && <div className={styles.tripMap}><TripRoute pickup={data.pickup} dropoff={data.dropoff} /></div>}
      </div>
    </>
  );
}
