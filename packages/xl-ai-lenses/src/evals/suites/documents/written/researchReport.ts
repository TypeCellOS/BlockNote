import {
  bold,
  bullet,
  document,
  heading,
  italic,
  link,
  named,
  numbered,
  paragraph,
  quote,
  table,
} from "./blocks.js";

// A report on interviews with users: long paragraphs, quotes of users, and
// two tables. The company, the persons and the numbers are invented. The
// term "pickup station" occurs in many blocks, and the numbers of the
// second table agree with the text.

export const researchReport = document([
  named("title", heading(1, "What riders told us")),
  paragraph([
    italic(
      "A report on 18 interviews with riders in Utrecht and Ghent. Written by Aiko Brandt and Selin Arslan, 30 March.",
    ),
  ]),

  named("summary", heading(2, "Summary")),
  paragraph(
    "Between 9 and 20 March we talked with 18 riders, ten in Utrecht and eight in Ghent. Each interview took about 40 minutes and followed the same guide. We wanted to learn why riders book a second month or stop after the first one, and what role the pickup station, the delivery and the price play in that decision. This report gives the five findings that came back in most interviews, the numbers behind them, and what we recommend for the April release.",
  ),
  paragraph(
    "The short version: riders do not decide against a second month, they forget to decide. Twelve of the 18 riders did not know on which day their booking ends. Nearly all riders who knew the date had rebooked. This supports the plan for Kestrel, and it also tells us that a reminder is worth more than we thought.",
  ),

  named("method", heading(2, "Method")),
  paragraph(
    "We invited riders who started their first booking during the spring campaign, and riders who have been with us for more than six months. Half of the riders in each city had rebooked at least once. Tomas Lindqvist joined four interviews to hear the questions about support first-hand.",
  ),
  paragraph([
    "All interviews followed the ",
    link(
      "interview guide",
      "https://wiki.example.com/research/interview-guide",
    ),
    ", and its main questions are in the appendix of this report. We recorded the interviews with the permission of the riders, and deleted the recordings after we wrote the notes.",
  ]),
  paragraph(
    "The two of us wrote the notes of each interview on the same day. After the last interview we sorted all notes by topic, and counted for each topic how many riders spoke about it before we asked. A topic became a finding if more than a quarter of the riders had it, and if it can change what we build.",
  ),
  named(
    "participants",
    table([
      [
        "City",
        "Riders",
        "New in the spring campaign",
        "Rebooked at least once",
      ],
      ["Utrecht", "10", "6", "5"],
      ["Ghent", "8", "5", "4"],
    ]),
  ),

  named("riders", heading(2, "The riders")),
  paragraph(
    "The 18 riders are not one group. Three types came back, and each type has its own reason to stay or to stop.",
  ),
  named("commuter", heading(3, "The commuter")),
  paragraph(
    "Nine riders use the bike to go to work on four or five days of the week. They ride the same route each day, between 4 and 9 kilometers, and they compare the bike with a monthly ticket for the tram. For them the bike must be at the same place each morning, and it must not need thought. Most commuters had rebooked at least once.",
  ),
  named("student", heading(3, "The student")),
  paragraph(
    "Five riders are students. They book for the months of the semester and stop in the holidays, and they look at the price more than the other two types. Three of them share the cost of a bike with a roommate. Our terms do not allow that, but nobody told them.",
  ),
  named("newcomer", heading(3, "The newcomer")),
  paragraph(
    "Four riders moved to the city in the last half year. They booked a bike in their first week, before they knew their daily routes. They are the type with the most changes of pickup station and the most questions to support. When these first weeks go well, they are the riders who tell other people about us.",
  ),

  named("findings", heading(2, "Findings")),
  named("finding-1", heading(3, "1. Riders do not plan the next month")),
  paragraph(
    "Most riders think about their bike on the day they get it and on the day something goes wrong. Between those days, the booking is not on their mind. When we asked for the end date of the current booking, twelve riders could not name it, and four of them thought that the booking continues automatically. The riders who stopped after one month did not describe a decision. They described a morning on which the bike was no longer theirs, and a booking flow that was too long to repeat on the way to work.",
  ),
  quote(
    "I only noticed when the app said my booking was over. By then I was already late, so I took the tram, and after that I just did not book again.",
  ),
  paragraph(
    "For these riders, one tap is the difference. But the tap must come to them: a button on the home screen helps only the riders who open the app in the last week of a booking, and in our group that was fewer than half.",
  ),

  named(
    "finding-2",
    heading(3, "2. The pickup station matters more than the bike"),
  ),
  paragraph(
    "We expected riders to talk about the bike model. They talked about the pickup station. A pickup station on the way to work, with space to park in the evening, was the first reason for the choice of a bike in twelve interviews. Several riders in Ghent accepted an older bike model because its pickup station was two streets closer. Riders also speak of a pickup station as their own place, and a change of pickup station feels like a new product to them.",
  ),
  quote(
    "I do not care if it is the grey one or the blue one. I care that it stands at the station next to the bakery.",
  ),
  paragraph(
    "This is good news for Kestrel, because a rebooking keeps the pickup station of the last booking. It is a risk when a pickup station closes: the rider then loses the one thing that made the choice easy.",
  ),

  named("finding-3", heading(3, "3. A late delivery breaks trust quickly")),
  paragraph(
    'Five riders had at least one late delivery, four of them in Utrecht. None of them was angry about the delay itself. All five were angry that the app said nothing: the status stayed on "On its way" until the bike arrived, in one case three hours after the promised time. Two of the five riders wrote to support, and both said that the answer was friendly but came after the bike.',
  ),
  quote(
    "Tell me it is late and I will have a coffee. Tell me nothing and I will stand at the pickup station like a fool.",
  ),
  quote("The second time it happened, I started to look at other providers."),
  paragraph(
    "A late delivery in the first month is the strongest sign in our notes that a rider will not rebook. Three of the four riders in Utrecht with a late delivery had it in their first month, and all three stopped after that month.",
  ),

  named("finding-4", heading(3, "4. The price is clear, the invoice is not")),
  paragraph(
    "No rider called the monthly price too high, and most could name it without looking. The invoice is a different story. Eight riders could not explain at least one line of their last invoice, most often the deposit for the lock and the fee for a change of pickup station. Riders who do not understand an invoice do not complain. They trust the next price a little less, and they want to see the price again before they confirm anything.",
  ),
  quote(
    "The price on the button is fine. Then the invoice has three more lines and I think: what did I miss?",
  ),

  named("finding-5", heading(3, "5. Support is liked, but hard to find")),
  paragraph(
    "Ten riders had contact with support at least once. Nine of them called the answer friendly and clear. The problem is the way to support: the chat is in the account settings, three screens away from the place where a problem shows. Six riders searched the web for a phone number first, and two of them wrote a review in the app store because they did not find the chat.",
  ),
  quote(
    "The woman in the chat fixed it in two minutes. It took me twenty minutes to find the chat.",
  ),
  paragraph(
    "A link to support on the screens for the delivery and for the payment costs little, and it takes away most of this problem.",
  ),

  named("numbers", heading(2, "Numbers")),
  paragraph(
    "The table counts the riders for whom a finding was true. The group is small, so read the numbers as a direction and not as a share of all riders.",
  ),
  named(
    "numbers-table",
    table([
      ["Finding", "Utrecht (10 riders)", "Ghent (8 riders)", "All (18 riders)"],
      ["Did not know the end date of the booking", "7", "5", "12"],
      ["Chose the bike because of the pickup station", "6", "6", "12"],
      ["Had a late delivery at least once", "4", "1", "5"],
      ["Could not explain a line of the invoice", "5", "3", "8"],
      ["Searched the web for a way to reach support", "4", "2", "6"],
    ]),
  ),
  paragraph(
    "The two cities are different in one row only. Late deliveries were a problem of Utrecht in these weeks, because the depot in Utrecht moved on 9 March and the drivers had new routes. We do not think that the riders in Ghent are more patient. They had fewer reasons to be angry.",
  ),

  named("recommendations", heading(2, "Recommendations")),
  numbered([
    bold("Remind riders three days before the end of a booking."),
    " This is requirement R7 of the Kestrel specification, which has priority P3 today. We recommend P1.",
  ]),
  numbered([
    bold("Show the pickup station on the rebooking button."),
    " Riders decide by the pickup station, so the button must name it next to the price.",
  ]),
  numbered([
    bold("Tell riders when a delivery is late."),
    " A status text with a new time is sufficient. The team decided this on 17 March.",
  ]),
  numbered([
    bold("Explain each line of the invoice in the app."),
    " Start with the deposit for the lock.",
  ]),
  numbered([
    bold("Put a link to support where problems show."),
    " The screens for the delivery and for the payment are the first two places.",
  ]),
  paragraph(
    "Recommendation 3 is in the plan for the April release. We ask the team to add recommendations 1 and 2 to that plan, because they decide if Kestrel reaches the riders who need it most. The other two recommendations can wait for the May release.",
  ),

  named("limits", heading(2, "Limits of this study")),
  paragraph(
    "Eighteen interviews are not a survey. We talked only with riders who answered our invitation, and such riders are often more content or more annoyed than the average rider. All interviews were in Dutch or English, so we did not hear riders who use the app in French. We also did not talk with riders who stopped more than three months ago.",
  ),

  named("next", heading(2, "Next steps")),
  bullet(
    "Aiko: share the notes of all 18 interviews with the team by 2 April.",
  ),
  bullet(
    "Selin: plan six more interviews with riders who use the app in French.",
  ),
  bullet("Mara: decide on the priority of R7 before the April release."),

  named("appendix", heading(2, "Appendix: the interview guide")),
  paragraph(
    "These are the main questions of the guide. We asked them in this order, and we asked more questions when an answer was not clear.",
  ),
  numbered("Tell us about the last time you used the bike."),
  numbered("How did you choose this bike and this pickup station?"),
  numbered("When does your current booking end? How do you know?"),
  numbered("What did you do the last time a booking ended?"),
  numbered(
    "Was there a moment when you thought about stopping? What happened then?",
  ),
  numbered("Tell us about a delivery that did not go as you expected."),
  numbered("Look at your last invoice. What does each line mean?"),
  numbered(
    "When did you last have contact with our support? How did you find it?",
  ),
]);
