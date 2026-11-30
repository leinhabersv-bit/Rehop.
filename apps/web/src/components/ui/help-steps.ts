type HelpStep = { target: string; title: string; text: string };

const step = (target: string, title: string, text: string): HelpStep => ({ target, title, text });

const home = [
  step('a[href="#trip-planner"]', 'Plan your ride', 'Jump to the trip planner. Pick two popular places to start quickly, or search for any address or landmark.'),
  step('a[href="#ride-features"]', 'How it works', 'Jump to an overview of route estimates, pickup monitoring and recovery before you try a ride.'),
  step('[aria-label="Suggested routes"]', 'Try a suggested route', 'Tap a route to fill both places at once. Use Swap to reverse your pickup and destination.'),
  step('a[href="/book?search=1"]', 'Search by address', 'Look up a place anywhere in India and select the matching result to see a route.'),
  step('#pickup-protection-title', 'Pickup protection', 'Ride & Seek monitors your pickup. A stalled driver can trigger a backup offer. A confirmed cancellation can trigger automatic rebooking if you opt in.'),
  step('[aria-label="Ride update"]', 'Ride updates on Home', 'You can come back here during a ride. The update takes you straight to boarding, a backup offer, or your trip receipt.'),
];

const book = [
  step('.ride-planner [aria-labelledby="trip-route"] [data-help="locations"]', 'Pickup and destination', 'Choose where to meet your driver and where you’re going. Select a search result for each place.'),
  step('[data-help="describe-trip"]', 'Describe your trip with AI', 'Enter the trip in your own words, then review the places before using them.'),
  step('[data-help="trip-timing"]', 'Trip timing and map', 'See road distance, estimated drive time and the route. Choose Google traffic estimate to check current traffic and open the Google route here.'),
  step('[data-help="route-tools"]', 'Route tools', 'Refresh a traffic estimate or copy the timing report when that option is available.'),
  step('[data-help="fare-limit"]', 'Max fare', 'Set the most you want to pay for the ride or a replacement. The recommended ride must fit this limit.'),
  step('[data-help="auto-rebook"]', 'Auto-rebooking', 'Opt in for an eligible replacement after a confirmed driver cancellation. A delayed pickup still needs your approval to switch.'),
  step('[data-help="scenario"]', 'Try a scenario', 'Start with Driver gets stuck, or choose another option from Pickup scenario. These practice rides start at 20×.'),
  step('[data-help="find-ride"]', 'Find my ride', 'Get simulated fares and pickup times, then review the ride Ride & Seek recommends.'),
];

const review = [
  step('#book-recommendation [data-help="book-ride"]', 'Book your recommended ride', 'Check the proposed fare and pickup time. Book confirms the recommended simulated ride and opens tracking.'),
  step('[aria-labelledby="provider-estimates"] h2', 'Other provider estimates', 'See the other fares and pickup times Ride & Seek considered. The booking button stays with the recommended ride.'),
  step('[data-help="edit-trip"]', 'Edit trip', 'Return to your pickup, destination and budget before booking.'),
];

const journey = [
  step('[data-help="pickup-eta"]', 'Your driver’s approach', 'Check the pickup ETA and distance above the map. The car shows the simulated driver’s position on the way to you.'),
  step('[data-help="destination-eta"]', 'Your destination ETA', 'See the estimated arrival time and remaining distance. The car follows the destination route on the map.'),
  step('[data-help="speed"]', 'Playback speed', 'Use 20× to watch the simulated ride faster, tap Normal speed to return to 1×, or Pause before boarding. This also works after boarding.'),
  step('[data-help="skip-ride"]', 'Skip ahead', 'Jump to pickup, then confirm boarding. After boarding, Skip to drop-off opens your receipt.'),
  step('[data-help="simulate"]', 'Simulate a pickup problem', 'Tap Driver stops moving for a first test, or try Driver cancels or Driver asks to cancel. Watch what pickup protection does next.'),
  step('#recovery-title', 'Pickup protection', 'See what changed and why Ride & Seek is watching the pickup. Backup offers appear here for review when your approval is needed.'),
  step('#driver-message-title', 'Driver messages', 'Read the original message, what it may mean, and whether AI or keyword rules interpreted it. It’s one signal the app weighs alongside telemetry and your limits.'),
  step('#review-switch, #review-replacement', 'Review a backup', 'Check the replacement fare, pickup time, and any possible cancellation fee before deciding.'),
  step('#confirm-boarding', 'Confirm boarding', 'Tap when you’re in the car to start tracking the trip to your destination.'),
  step('[aria-label="Manage ride"] button', 'Cancel your ride', 'Open the cancellation review and check for a possible fee before confirming.'),
  step('#ride-activity', 'Ride activity', 'See what happened since booking, including pickup changes, driver messages and replacement updates.'),
  step('#trip-completed', 'Trip receipt', 'See the fare, estimated drive time and distance. Book another ride when you’re ready.'),
];

const history = [
  step('[data-help="history"]', 'Your rides', 'Open a past ride to view its status or receipt. This history is saved on this device.'),
  step('[data-help="delete-ride"]', 'Delete a past ride', 'Remove a completed or cancelled ride from this device’s history.'),
];

const navigation = [
  step('[aria-label="Page navigation"]', 'Back and forward', 'Return to an earlier screen or go forward again. Use Home when you want to start from the main screen.'),
  step('[aria-label="Main navigation"], [aria-label="Mobile navigation"]', 'Find your way around', 'Use Book to plan a ride and Your rides to open history. During a ride, use Track ride to get back to your pickup or destination.'),
];

export function helpSteps(path: string) {
  if (path === '/book') return [...book, ...navigation];
  if (path === '/compare' || path === '/quotes') return [...review, ...navigation];
  if (path.startsWith('/journey/')) return [...journey, ...navigation];
  if (path === '/trips') return [...history, ...navigation];
  return [...home, ...navigation];
}
