import {
  bold,
  bullet,
  checkItem,
  document,
  heading,
  inlineCode,
  italic,
  named,
  numbered,
  paragraph,
  table,
} from "./blocks.js";

// The notes of a weekly meeting of a product team. The company, the persons
// and the numbers are invented. The title is centered, which markdown does
// not show.

/** The open questions: the question, its owner, and the date for the answer. */
export const openQuestions = [
  [
    "Do we need the approval of legal for the status texts?",
    "Tomas",
    "24 March",
  ],
  [
    "Who covers support in the week of 6 April, when Tomas is away?",
    "Mara",
    "27 March",
  ],
  ["Can the budget of the Utrecht campaign move to Ghent?", "Aiko", "31 March"],
];

export const meetingNotes = document([
  named(
    "title",
    heading(1, "Product sync, week 12", { textAlignment: "center" }),
  ),
  paragraph([bold("Date: "), "Tuesday 17 March, 10:00 to 10:45"]),
  paragraph([
    bold("Present: "),
    "Mara Okafor, Jonas Weller, Priya Raman, Tomas Lindqvist, Aiko Brandt",
  ]),
  paragraph([bold("Absent: "), "Selin Arslan (on leave until 24 March)"]),

  named("agenda", heading(2, "Agenda")),
  numbered("Kestrel: status of the new booking flow"),
  numbered("Support: tickets of the last two weeks"),
  numbered("Data: first numbers of the spring campaign"),
  numbered("Plan for the April release"),

  named("updates", heading(2, "Updates")),
  named("kestrel", heading(3, "Kestrel")),
  paragraph(
    "Jonas showed the new booking flow on the test build. A rider can now rebook a bike in one tap from the home screen, and the app remembers the last pickup station. The team tested it with twelve riders in Utrecht last week. Each test took about fifteen minutes, and Priya watched the riders use the app without help from the team.",
  ),
  bullet("Nine of the twelve riders completed a rebooking without help."),
  bullet(
    "Three riders did not find the new button, because it is below the map.",
  ),
  bullet([
    "Payment still fails for riders with an expired card. Jonas tracks this as ",
    inlineCode("KES-212"),
    ".",
  ]),
  paragraph(
    "Priya will move the button above the map and test again with six riders. If five of the six find the button in less than ten seconds, the design is final.",
  ),

  named("support", heading(3, "Support")),
  paragraph(
    "Tomas went through the tickets of the last two weeks. Most of them are about late deliveries, and the number of payment tickets went down after the fix of 3 March. The median time to a first answer was 3 hours and 20 minutes, which is 40 minutes more than the goal.",
  ),
  named(
    "tickets",
    table([
      ["Topic", "Tickets", "Change to the two weeks before"],
      ["Late delivery", "41", "+12"],
      ["Payment", "18", "-9"],
      ["Damaged bike", "11", "+1"],
      ["Account and login", "7", "-2"],
    ]),
  ),
  paragraph([
    "Tomas asks for a clear text in the app when a delivery is late. ",
    italic("Riders write to support because the app tells them nothing."),
    " He has a draft of three status texts, and he wants a review by Mara before the texts go to legal.",
  ]),

  named("data", heading(3, "Data")),
  paragraph(
    "Aiko has the first numbers of the spring campaign. The campaign started on 2 March in Utrecht and Ghent, with posters at the pickup stations and a free first week for new riders.",
  ),
  bullet("1,240 new riders signed up, against a goal of 1,000."),
  bullet(
    "The share of riders who book a second month is 61 %, which is 4 points below the winter campaign.",
  ),
  bullet("Ghent has twice as many signups for each euro as Utrecht."),
  paragraph(
    "Mara asked why Ghent is so much cheaper. Aiko thinks that the posters at the two stations of the university did most of the work, because half of the new riders in Ghent are students. The team does not know yet if these riders stay as long as the riders in Utrecht. Aiko has that number at the end of April.",
  ),

  named("release", heading(3, "April release")),
  paragraph(
    "Mara went through the plan. The date of the release stays 21 April, and the update of the app must be at the two app stores by 14 April for their review. Four features are in the plan.",
  ),
  named(
    "features",
    table([
      ["Feature", "Owner", "Status", "Risk"],
      [
        "Kestrel (one-tap rebooking)",
        "Jonas",
        "In test",
        "KES-212 must be closed first",
      ],
      [
        "Status texts for late deliveries",
        "Tomas",
        "Not started",
        "Can need the approval of legal",
      ],
      ["New pickup station Ghent South", "Priya", "Ready", "None"],
      [
        "Invoice with one line for each fee",
        "Aiko",
        "In design",
        "Can move to the May release",
      ],
    ]),
  ),
  paragraph(
    "If Kestrel is not ready on 31 March, the release ships without it, and Kestrel moves to the May release. Nobody wants a second date for the same release.",
  ),

  named("decisions", heading(2, "Decisions")),
  bullet([
    bold("Kestrel ships in the April release"),
    ", if the payment bug KES-212 is closed by 31 March.",
  ]),
  bullet([
    bold("The rebooking button moves above the map."),
    " Priya owns the change.",
  ]),
  bullet([
    bold("Late deliveries get a status text in the app."),
    " This is a new task for the April release.",
  ]),
  bullet([
    bold("The spring campaign continues in Ghent only"),
    " after 1 April.",
  ]),

  named("actions", heading(2, "Action items")),
  checkItem("Jonas: close KES-212 (expired cards) by 31 March"),
  checkItem(
    "Priya: move the rebooking button and test with six riders by 24 March",
  ),
  checkItem("Tomas: write the status texts for late deliveries by 27 March"),
  checkItem(
    "Aiko: send the campaign numbers for each city to Mara by 20 March",
    true,
  ),
  checkItem("Mara: update the plan for the April release by 19 March", true),

  named("questions", heading(2, "Open questions")),
  // Each question has one sub-item with its owner.
  ...openQuestions.map(([question, owner, date]) =>
    bullet(question, [bullet(["Owner: ", bold(owner), `, answer by ${date}`])]),
  ),

  named("next", heading(2, "Next meeting")),
  paragraph(
    "Tuesday 24 March, 10:00. Selin is back and takes the notes. The first topic is the result of the second test of Kestrel, and the second topic is the answer of legal on the status texts.",
  ),
]);
