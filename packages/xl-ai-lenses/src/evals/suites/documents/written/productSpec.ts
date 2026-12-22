import {
  bold,
  bullet,
  codeBlock,
  colored,
  document,
  heading,
  inlineCode,
  named,
  numbered,
  paragraph,
  table,
} from "./blocks.js";

// The specification of a product feature, with four tables, user stories
// with sub-items, and three code blocks. The company, the persons and the
// numbers are invented. The status and the levels of the risks have a text
// color, which markdown does not show.

/** The rows of the table of requirements. The first row is the header row. */
export const requirements = [
  ["ID", "Requirement", "Priority", "Owner"],
  [
    "R1",
    "The home screen shows a rebooking button from seven days before the end of a booking.",
    "P1",
    "Priya",
  ],
  [
    "R2",
    "One tap on the button books the same bike for the next month.",
    "P1",
    "Jonas",
  ],
  ["R3", "The button shows the price of the next month.", "P1", "Jonas"],
  [
    "R4",
    "The rider gets a confirmation by email in less than one minute.",
    "P2",
    "Jonas",
  ],
  [
    "R5",
    "A rider can undo the rebooking for 24 hours without a fee.",
    "P2",
    "Mara",
  ],
  [
    "R6",
    "Support can see in the admin tool if a booking came from Kestrel.",
    "P2",
    "Tomas",
  ],
  [
    "R7",
    "The app reminds the rider three days before the end of a booking.",
    "P3",
    "Priya",
  ],
];

/** The rows of the table of the changelog. The first row is the header row. */
export const changelog = [
  ["Date", "Change", "By"],
  ["2 March", "First draft", "Mara"],
  [
    "9 March",
    "Requirement R5 (undo) added after the review with support",
    "Mara",
  ],
  ["12 March", "Rollout dates moved by one week", "Jonas"],
];

const REQUEST = `{
  "bookingId": "bk_48213",
  "months": 1,
  "source": "kestrel"
}`;

const RESPONSE = `{
  "bookingId": "bk_48214",
  "previousBookingId": "bk_48213",
  "bikeId": "bike_0931",
  "pickupStation": "utrecht-central",
  "start": "2026-04-01",
  "end": "2026-04-30",
  "price": { "amount": 3900, "currency": "EUR" },
  "undoUntil": "2026-04-02T09:15:00Z",
  "source": "kestrel"
}`;

const CLIENT = `export async function rebook(bookingId: string): Promise<Booking> {
  const response = await api.post("/v2/bookings/rebook", {
    bookingId,
    months: 1,
    source: "kestrel",
  });
  if (!response.ok) {
    // The screen shows a message for each error code.
    throw new RebookError(response.error.code);
  }
  return response.booking;
}`;

export const productSpec = document([
  named("title", heading(1, "Kestrel: one-tap rebooking")),
  paragraph([
    bold("Status: "),
    colored("In review", "orange"),
    ". ",
    bold("Owner: "),
    "Mara Okafor. ",
    bold("Last change: "),
    "12 March.",
  ]),

  named("summary", heading(2, "Summary")),
  paragraph(
    "Riders who rent a bike for a month often rent the same bike again. Today they must go through the full booking flow of seven screens. Kestrel lets a rider book the same bike for the next month in one tap.",
  ),
  paragraph(
    "We expect that Kestrel raises the share of riders who book a second month from 61 % to 68 %.",
  ),

  named("background", heading(2, "Background")),
  paragraph(
    "We rent bikes by the month. A rider books a bike in the app, gets it at a pickup station, and brings it back at the end of the month or books again. In the last year, between 58 % and 63 % of the riders booked a second month, and that share did not move much with a change of the price or with a campaign.",
  ),
  paragraph(
    "Riders who stopped told support the same two things again and again. They did not know that the booking ended, and the full booking flow was too long to repeat on a busy morning. Kestrel is our answer to the second problem. The reminder of requirement R7 is our answer to the first, and it can come later.",
  ),

  named("goals", heading(2, "Goals")),
  bullet("A rider can rebook the same bike in one tap from the home screen."),
  bullet(
    "The app uses the pickup station and the payment method of the last booking.",
  ),
  bullet("A rider sees the price of the next month before the tap."),

  named("non-goals", heading(2, "Non-goals")),
  bullet(
    "A change of the bike model during a rebooking. The rider uses the normal booking flow for that.",
  ),
  bullet("Rebooking for more than one month."),
  bullet("Rebooking on the website. Kestrel is for the app only."),

  named("metrics", heading(2, "Metrics")),
  paragraph(
    "We read these numbers four weeks after the rollout to all cities, and we compare them with the four weeks before the first step of the rollout.",
  ),
  named(
    "metrics-table",
    table([
      ["Metric", "Today", "Goal"],
      ["Riders who book a second month", "61 %", "68 %"],
      ["Rebookings that start on the home screen", "0 %", "50 %"],
      ["Median time for a rebooking", "2 min 40 s", "10 s"],
      [
        "Tickets about a rebooking by accident, for each 1,000 rebookings",
        "No data",
        "Fewer than 5",
      ],
    ]),
  ),

  named("requirements", heading(2, "Requirements")),
  paragraph(
    "Each requirement has an ID. The priority is P1 (must have), P2 (should have) or P3 (can wait).",
  ),
  named("requirements-table", table(requirements)),

  named("stories", heading(2, "User stories")),
  numbered(
    "As a rider, I want to keep my bike for one more month without a new search.",
    [
      bullet("The rebooking uses my last pickup station."),
      bullet("I see the price before I confirm."),
    ],
  ),
  numbered(
    "As a rider with an expired card, I want a clear message, so that I can add a new card.",
    [
      bullet("The message names the card and its end date."),
      bullet("One tap opens the payment settings."),
    ],
  ),
  numbered(
    "As a support agent, I want to see how a booking was made, so that I can help the rider faster.",
    [bullet('The admin tool shows "Kestrel" next to the booking.')],
  ),

  named("api", heading(2, "API")),
  paragraph([
    "The app sends one request to ",
    inlineCode("POST /v2/bookings/rebook"),
    ", with the ID of the booking that ends:",
  ]),
  codeBlock("json", REQUEST),
  paragraph(
    "The server answers with the new booking, the price in cents, and the time until which the rider can undo the rebooking:",
  ),
  codeBlock("json", RESPONSE),
  paragraph(
    "If the rebooking is not possible, the server answers with an error code, and the app shows a message for that code.",
  ),
  named(
    "errors-table",
    table([
      ["Code", "Meaning", "Message in the app"],
      [
        [inlineCode("card_expired")],
        "The card of the last booking is not valid now.",
        "Your card ended. Add a new card to rebook.",
      ],
      [
        [inlineCode("bike_unavailable")],
        "A different rider has the bike next month, or the bike is in repair.",
        "This bike is not free next month. Choose a different bike.",
      ],
      [
        [inlineCode("station_closed")],
        "The pickup station of the last booking is closed.",
        "Your pickup station is closed. Choose a different station.",
      ],
      [
        [inlineCode("open_invoice")],
        "The rider has an invoice that is not paid.",
        "Pay your open invoice to rebook.",
      ],
    ]),
  ),
  paragraph("The app calls the endpoint with one function:"),
  codeBlock("typescript", CLIENT),

  named("edge-cases", heading(2, "Edge cases")),
  bullet(
    "The booking ends today: the button stays on the home screen until midnight.",
  ),
  bullet(
    "The rider has two bookings at the same time: the home screen shows one button for each booking, with the name of the bike.",
  ),
  bullet(
    "The price of the next month is different: the button shows the new price, and the confirmation names the difference.",
  ),
  bullet(
    "The rider has no network: the app keeps the tap for ten minutes and sends the request when the network is back.",
  ),

  named("rollout", heading(2, "Rollout")),
  numbered("23 March: internal test with the team."),
  numbered("7 April: 10 % of the riders in Utrecht."),
  numbered("21 April: all riders in Utrecht and Ghent."),
  numbered("5 May: all cities."),

  named("risks", heading(2, "Risks")),
  bullet([
    colored("High: ", "red"),
    "A rider rebooks by accident. The undo of requirement R5 lowers this risk.",
  ]),
  bullet([
    colored("Medium: ", "orange"),
    "The payment provider refuses a card that it accepted a month before.",
  ]),
  bullet([
    colored("Low: ", "green"),
    "A pickup station closes between two bookings.",
  ]),

  named("questions", heading(2, "Open questions")),
  bullet("Does the undo of R5 also work after the bike is delivered?"),
  bullet("Do we show the rebooking button to riders with an open invoice?"),

  named("changelog", heading(2, "Changelog")),
  named("changelog-table", table(changelog)),
]);
