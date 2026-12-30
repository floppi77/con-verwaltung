# Changelog

Installing new versions: see [docs/Update.md](docs/Update.md) (German). · [Deutsche Fassung](CHANGELOG.md)

## 0.98.14 – 30 December 2026

### New

- When you correct the amount received, you can see which payments will be reduced and by how much before you save.
- Admins can see which cons use the same payment reference prefix.

### Fixed

- After a price change, “Paid” checks each registration separately and shows the amount recorded.
- Reversing a refund restores each instalment to its original position so a later reduction affects the correct year.
- You can correct the date of a single transfer again after reversing a refund.
- If reversing a refund changes VAT on payments received, the app asks for confirmation and shows the change for each month.
- If the payment term or a manually entered tax point changes, you have to review the invoice again.

<br>

## 0.98.13 – 30 December 2026

### New

- A refund entered twice or by mistake can be reversed on the registration. The payment history records it.
- The “Paid” switch shows the amount it records.
- If the con is still a draft, the app reminds you that invoices and payments count anyway.
- Before archiving, the app tells you that attendees can no longer download their invoice afterwards.

### Fixed

- “Paid” no longer records an amount that has changed since the list was opened.
- A single invoice is only created the way you saw it in the preview or the confirmation.
- Pages opened before the update must reload before they save payments, prices or invoices.
- If tax status and invoice settings do not match, the app asks before the transaction list and DATEV file.
- The finance documentation explains correctly how to fix a duplicate refund.
- The note on archived cons says what you can still edit there.

<br>

## 0.98.12 – 30 December 2026

### New

- If the price changes while someone has the registration form open, the app shows the new amount first. It only saves what the person has seen.
- If an invoice no longer matches after a payment is corrected, the app says so when you save.

### Fixed

- Double-clicking “Record refund” no longer records it twice.
- A window showing old data no longer overwrites a newer payment. The list reloads instead.
- If an advance invoice lists different payments from those on record, no final invoice is created until it is cancelled.
- The app also spots duplicate receipts containing other invisible characters, for example from copied text.
- If the organisers have set an amount, the form now shows it when you change the registration.
- The form for changing a registration no longer runs past the right edge on narrow phones.

<br>

## 0.98.11 – 30 December 2026

### New

- If you extend a registration and prices have changed since then, the app tells you before you save.

### Fixed

- If someone pays too much and gets the rest back, that part no longer counts as “deleted” and can no longer be deleted.
- “Tax data” counts a registration with such a refund only once.
- In curly brackets, the invoice number prefix now only accepts {JJJJ}.
- The app rejects names and receipt details made up only of invisible characters. It also spots duplicate receipts that contain them.
- An incomplete request to the invoice settings no longer sets the tax to “none”.

<br>

## 0.98.10 – 29 December 2026

### New

- When you save a payment, the message states the amount and day that were saved.
- If you enter less than before, the app tells you first that it reduces the payments entered last.

### Fixed

- After a correction or return, invoices state the right payment day.
- With several instalments, the invoice lists each payment with amount and day.
- If you confirm a registration again after a partial refund, the tax of both years stays the same.
- When you enter payments, the day shown always counts, in the time zone of the con.
- “Profit & loss” no longer reports payments with an advance invoice as “without an invoice”.

### Other

- The description of the finance features is more precise, for example on export, record keeping and e-invoices.

<br>

## 0.98.9 – 29 December 2026

### New

- Invoices in Germany: If a legal form such as “GmbH” or “e. V.” is in the name instead of under “Company”, the e-invoice notice still appears.

### Fixed

- A refund or withdrawn instalment no longer shifts the payment day of the remaining payment.
- Later payments and the final invoice no longer change the tax of an advance invoice.
- Required details on invoices must be visible. Invisible characters or emojis alone are not enough.
- For DATEV, the bank account can no longer also be entered as an income or expense account.
- The tax is right to the cent even with rare rates with decimals.
- If you empty the payment day, a message appears at the field. Until now, today's date was used.

### Other

- Bank matching with a statement file has been removed. You enter payments in the registration.

<br>

## 0.98.8 – 29 December 2026

### New

- You can view the confirmed notice on the finance features again at any time, under “Invoices”, “Profit & loss” and “Tax data”.
- The invoices page points out when the issuer has no account number.
- If a payment date is in an earlier year and before the registration, the app asks. For expenses it asks after one year.
- Self-hosted: the invoices page warns when the check address on invoices only works in your own network.

### Fixed

- “Transfer to this account” only appears on invoices when an account number is stored.
- A long sender line no longer loses its end on the invoice.
- A recipient name made only of emojis no longer produces an invoice without a name.
- The lists for the tax office show payment days in the con's time zone.
- On phones, the expense list no longer breaks names in the middle of a word.

### Other

- The DATEV file states its creation time in German time.

<br>

## 0.98.7 – 29 December 2026

### New

- One shared notice for invoices, “Profit & loss” and “Tax data”, to be confirmed once. It appears as soon as you switch on invoices.
- Limits and known errors of the finance features can be read right in the app.
- Anyone registered keeps their price when prices change, until their booking changes. The form and the invoice show it that way too.
- “Profit & loss” warns you if the tax status under “Country & law” does not match the settings of a con.

### Fixed

- New prices, room types or rates no longer change the tax of payments already recorded.
- An advance invoice with your own items and the report now show the same tax.
- Bank statement: the app checks all status columns and a foreign currency next to the amount. Reversed and pending lines are no longer ticked.
- Without a confirmed notice, the server creates no invoice either. Until now only the interface checked this.
- If a guest only changes their name or diet after a price increase, their amount stays the same.

### Other

- Germany and Austria: if the reason for an invoice without VAT or at 0% is missing, no invoice is created.
- Tax rates are limited to 30%.
- [Finance features](docs/Finance-Features.md) lists the fixed errors and what you should check.

<br>

## 0.98.6 – 29 December 2026

### New

- Before the first invoice, an admin confirms that they check tax rates, invoices and reports themselves.
- New page [Finance features](docs/Finance-Features.md): guide, limits and known errors of earlier versions.
- If you change a con's tax, the app asks whether this also applies to payments already received without an invoice, and names the amount per year.
- If a new invoice changes the tax of earlier payments, the app names year and amount beforehand.
- The app asks before creating an invoice with an unusual tax rate, 0% without a reason or a possible e-invoice duty.
- A retention period shorter than usual triggers a warning.
- Bank statement: lines the app does not take into account can be viewed in full.

### Fixed

- Bank statement: outgoing and reversed transactions are no longer suggested as payments.
- Cancelling an invoice no longer changes the tax of payments already recorded.
- Amount fields reject typing errors such as “0.125” or “12 34,56” in the German interface.
- The app reports characters the PDF cannot show before it creates the invoice.
- The same receipt can no longer be entered twice with different capitalisation.
- Payment lists for tax show each instalment with its own day. Until now they all showed the first one.
- “Without an invoice” in the financial summary now counts cancelled invoices and no longer counts fully refunded registrations.
- A refund can no longer be dated before the payment or be higher than it.
- A registration confirmed again keeps the days of all its earlier instalments.
- The e-invoice notice was missing for services from 2026 invoiced after 30 June 2027.

### Other

- If “Country & law” says you do not charge VAT, you can no longer create an invoice with tax.
- The issuer form now says that a tax number or VAT ID is required.
- “Profit & loss” shows the period and cons next to the result, “Tax data” shows received, refunded and balance separately.
- “Data for the tax office” is now called “Tax data”. Its invoice list gives the app version.
- Payment methods: for Germany and Austria there is a note that the app is not a till.

<br>

## 0.98.5 – 29 December 2026

### New

- Invoices that are created automatically can wait for your approval first. This is the recommended setting.
- Without approval, invoices are only sent once you have viewed and confirmed the sample invoice.
- Before creating several invoices you see recipient, amount, tax and a preview for each one. Unusual ones are at the top.
- The overview tells you when invoices are waiting for your approval.

### Fixed

- English invoices showed German text for reductions.
- USA: advance and final invoice now add up to exactly the tax of the registration. Before, it was sometimes off by one or two cents.
- Registrations over €10,000 can be recorded as paid.

### Other

- The prepared e-invoice passes the official German validator. It is not built in yet.

<br>

## 0.98.4 – 29 December 2026

### New

- If a service appears on the invoice at 0%, you enter the reason under “Tax”.
- If you change the amount of a registration, the overview marks invoices that no longer match.
- Invoices of a deleted con can be viewed and cancelled under “Data for the tax office”.
- From 2027 on, the app points out that invoices to businesses in Germany may have to be electronic invoices.

### Fixed

- With an amount set by hand, the invoice used the general tax rate instead of the one for overnight stays or day guests.
- Amounts paid in excess now appear on the invoice as “Overpaid”.
- The app warns if “Country & law” and the tax on the invoice contradict each other.
- If an automatic invoice fails, this now appears under “Problems”.
- Long footers no longer overlap on the invoice.
- If the database was overloaded right after saving, registration reported an error although it had been saved.
- Buttons on the meal card of the board were cut off with large text.

### Security fixes

- The server now stops very large requests at once. Before, it read them into memory completely.
- With your own domain, the app redirects unencrypted visits to https and no longer accepts data over them.
- Downloadable tables are better protected against injected formulas.

<br>

## 0.98.3 – 29 December 2026

### New

- Questions about meals are now under Board › Announcements. You choose what the answer means for the kitchen: “Who is eating?”, “Something else instead” or “In addition”.
- “Ask about individual meals” under “Meals & prices”: The registration asks yes or no for single meals. This replaces the previous meal question.
- The kitchen now counts in full days everywhere, matching “My plan”. You can set “Exactly by arrival and departure” under Food › Kitchen.
- “Prices” now says whether and where to split them by service and tax rate, matching your legal form and tax.
- The invoice settings are clearly divided into sections. When splitting prices, each service has its own line and colour.
- When splitting prices, up to five other services per night or day are possible. The amount left over from the price is shown.
- Admins can add, change and remove the billing address of a registration.
- The kitchen sees below each number how it comes about. Pizza, barbecue and the like have a line of their own, also in print and in the kitchen link.
- If you move the dates of the con, the app asks whether tables, programme and meals should move along, be deleted or stay.
- Rooms and game tables can be deleted together with their games.
- Large text fields have a handle to make them bigger, also on phones.
- “Package holiday” and “Invitation text” can be collapsed. If something is still open, the collapsed card says so.

### Fixed

- People who chose pizza instead of dinner were still counted for dinner.
- A “no” on the board did not take anyone off the kitchen's numbers.
- “My plan” only shows meals for which the kitchen is counting on you.
- A note about an undeliverable email sometimes appeared as an error on an unrelated field.

<br>

## 0.97.2 – 28 December 2026

### New

- Modules: “Core module” marks what all other modules in a section need, for example “Board”.
- Templates: the comparison has a new design. Items that exist on one side only are listed together, and you can swap the selection.

### Fixed

- Modules: the message shown when switching off now says that modules switched off along with it must be switched on again one by one.
- Management: if you type right after opening a page, the field no longer loses focus when more data arrives.
- Statistics and overview: the number tiles fill the full width.

<br>

## 0.97.1 – 28 December 2026

### Fixed

- Invoices: the form with split prices was slow to respond in Safari.
- Invoice list: names and labels no longer break in the middle of a word in narrow windows.

### Other

- Notes on law and tax now say clearly: all templates and suggestions in the app are legally unchecked, not just the marked ones.

<br>

## 0.97.0 – 28 December 2026

### New

- “Country & law” and the setup assistant ask for legal form and tax status and make suggestions.
- Invoices: A sample invoice shows your settings as a PDF, even before there are any registrations.
- Invoices: You can create several at once and have them emailed straight away if you like.
- Invoices: When splitting prices, drinks can also be entered as a fixed amount.
- “Profit & loss” can show a single con across all years, including open items.
- Registration: A note from the kitchen can appear next to diet and allergies, for example what it can cook.
- If you switch sections without saving, the management asks what to do.
- Expenses: If a receipt has no number, a button enters a reference made of the date and a counter.
- Moving receipts out: Photos and PDFs can be downloaded as a ZIP and then removed from the database. The expenses stay.
- Templates have their own menu item under “Con”. You can compare two cons or templates there.
- “Save as template” is now also in the “⋯” menu of every con on the start page.
- Notes in the management link straight to the section they mention, for the privacy text right to the field.

### Fixed

- The “Paid” switch sometimes jumped back if an amount had just been typed in.
- Registrations with an amount of 0 made before prices were entered now stand out and can be recalculated.

### Other

- “Invoices” has a new layout. If something is missing for an invoice, the reason is shown with a link.
- Expenses: The “Receipt number” field explains where to find the number. A duplicate is reported right at the field.
- “Modules” shows one short sentence per module, in two columns on a PC. Details are under “More”.
- “Registration” is shorter: four boxes instead of six, with all deadlines together.
- Boxes in the management have a pale stripe on the left in the colour of the colour scheme.
- Demo: Every expense has a matching receipt. Card payment and a con with a fixed number of places are new as well.

<br>

## 0.96.0 – 28 December 2026

### New

- The poster for participants also works without a QR code. It then shows times, meal times, rooms and programme.
- Every button lights up briefly when you tap it. Where nothing else visibly changes, a short message appears as well.
- “Preview” for the legal notice opens a window and also shows text you have not saved yet.

### Fixed

- Receipt photos: the app now finds the receipt on a busy background, for example held in a hand above a light floor.
- “Automatic” when cropping now shows that it is searching and what it found.
- In settings and management, the mouse wheel now scrolls the page even when the pointer is over the menu.
- Invoice check and lists now tell you when they have reloaded and nothing has changed.

### Other

- The colours of the start page are described more clearly. Each con keeps its own colours.
- The statistics tabs are now called “Overview”, “Details” and “Past cons”.
- The fields for opening a table now carry a note that too many fields make the board hard to read.
- Usage and performance explain more precisely what counts towards storage and daily limits.
- Texts in the app, emails, guides and docs are shorter and clearer.

<br>

## 0.95.1 – 28 December 2026

### Fixed

- Receipts: The suggested crop also works on patterned tables such as wood.

<br>

## 0.95.0 – 28 December 2026

### New

- Overnight stay: Cons without their own rooms: “Everyone arranges their own”, guests register for days only.
- Places: Instead of the rooms, a total number you enter can count while the rooms are not fixed yet.
- Card payment: New payment option via a provider’s payment link; with Stripe including amount and registration number.
- Discount per payment method: As a percentage or fixed amount; registration then asks how someone would like to pay.
- Tax rates per service: Room, food, drinks, programme and one service of your own can be taxed separately on invoices.
- Margin scheme: For bought-in rooms and food in Germany and Austria, with the required note on the invoice.
- Margin statement: Compares planned and actual purchase costs, also as a table in the data for the tax office.
- Receipts: Photos of receipts can be cropped and rotated, the app suggests the crop and shrinks large photos.
- Room plan: Photos of rooms can also be cropped and rotated when uploading.
- Reports: Organisers and admins can get a push notification, switched on per device under “Reports”.

### Fixed

- Overnight stay & rooms: The page warns if there are 0 places without rooms. Guests no longer see an overnight stay that is not available.

### Other

- Fields when opening a table: Grouped by place, duration, game, rules and custom fields, nothing under “Rarely used” any more.

<br>

## 0.94.1 – 27 December 2026

### Fixed

- Statistics: In Safari 27.2 the page no longer takes several seconds to appear.
- Top menu: The labels fit their buttons even at 320 pixels wide with a wide font.
- Settings: If you use the keyboard while the page is still loading, you stay on the button you chose.

### Other

- Change list: There is more space between the versions.

<br>

## 0.94.0 – 27 December 2026

### New

- Statistics: Figures without names for all or selected cons, as CSV; the old “Figures” are now there under “Saved”.
- Emails are counted: Only the number per day, con and type, without recipients or content. Earlier figures are worked out where data still exists.
- Refresh: The button shows how recent the figures are.
- Top menu: A line separates “Cons” and “Settings” from the selected con’s links; very narrow screens show icons only.

### Fixed

- Management: Text typed right after saving is no longer lost.
- Demo bar: The collapse button is now on the left.

### Other

- Before deleting con data, more figures are kept.
- Project tidied: Old documents removed; the changelog is shorter and now also available in English.

<br>

## 0.93.7 – 27 December 2026

### Fixed

- Kitchen: Printouts always fetch the latest figures first. Until now, new registrations and allergies could be missing.
- Email sending: Providers now appear as buttons in step 1.
- Kitchen without names: Email addresses with spaces around the @ are now hidden too.
- Minor fixes: Addresses without a con lead to the home page; board on tablets and narrow phones.

### Other

- Home page loads faster with many cons.

<br>

## 0.93.6 – 27 December 2026

### Fixed

- Usage: On narrow phones, the percentages for the last 7 days no longer overlap.

<br>

## 0.93.5 – 27 December 2026

### New

- Proton Mail: New under “Own mailbox”; needs a paid plan and your own domain.
- Database in the EU: The setup wizard guides you through it, also later (docs/EU-Datenbank.md).
- Privacy text: The app fills in the database location and Proton’s details itself.
- Self-hosted usage: Shows rows, requests and database size; the main admin can enter limits.

### Fixed

- Minor fixes: German text in the English view, Kitchen on narrow screens, registration form.

<br>

## 0.93.4 – 27 December 2026

### Fixed

- Board: It uses far less database capacity, so the free daily limit is enough for much larger cons.
- Usage: A correct read-only key was wrongly rejected.
- Error messages now appear only once, right next to the field.
- Open board: Cooking entries and deleted data now update by themselves within a few minutes.
- Saving: If the database drops out mid-save, everyone now sees the saved change.

<br>

## 0.93.3 – 27 December 2026

### New

- Overload and daily limit: Clear messages instead of internal errors; saved data is kept.
- Usage: Bars show Cloudflare usage to match your plan, with a warning from 75%.
- Read-only key: The main admin adds it once; read access only, stored encrypted.
- Busy times: Joining games, the waiting list and games you bring retry by themselves.
- Missing details are marked in red at the field everywhere.
- Allergies: Admins can now edit entries, not just delete them; the log does not record the content.
- Kitchen without names: Check entries beforehand; the app cannot spot nicknames or typos.

### Fixed

- Allergies: A polite “no, thank you” no longer counts as an allergy.
- Double taps no longer create anything twice.
- Minor fixes: Deleting people, overload messages, test email; the people list uses less database capacity.

### Security fixes

- Kitchen without names: Differently spelt names, email addresses, phone numbers and web addresses are now hidden.

<br>

## 0.93.2 – 27 December 2026

### New

- Busy times: Tables and flea market offers are retried automatically.

### Fixed

- Opening tables: Much faster under load, with no false errors.
- Kitchen: Bracketed ingredients and exact wording are no longer lost; duplicate allergy groups are fixed.
- Archiving and invitations: Page views no longer archive a con; no invitations go out after it ends.
- Keyboard: “Jump to …” and the registration list filters now work properly.

### Security fixes

- Kitchen without names: Names in allergy entries are hidden; if in doubt, the kitchen is told to ask the organisers.
- After updating: Check any printouts or kitchen links without names that you have already shared.

<br>

## 0.93.1 – 27 December 2026

### New

- Change email: Anyone changing a registration is emailed the changes, without the content of personal details.
- “Registration page (preview)” shows the form without sending anything.
- Registration and guides: Room split shown in the summary; the top bar is explained.

### Fixed

- Refunds: No more double counting or impossible entries.
- Rooms: Restoring from the bin no longer overfills rooms; the suggestion keeps families together better.
- Fully booked: Clearer message; people can still edit their details at an overbooked con.
- Arrivals and invitations: Late arrivals no longer count as missing; “last con” is correct.
- Minor fixes to registration, board and Kitchen.

<br>

## 0.93.0 – 27 December 2026

### New

- Room requests: Group registrations are asked who wants to share with whom; optional and changeable later.
- Children under 18 always stay with their supervisor when splitting rooms.
- Room plan: The suggestion follows the requests and gives its reason; the split is shown everywhere.

### Fixed

- Room plan: A child and their supervisor are no longer separated.
- Data access report: The English version is now fully translated.

<br>

## 0.92.3 – 26 December 2026

### New

- Kitchen: The overview shows per day and meal how many eat, including vegetarian, vegan and allergic; tap for details.
- Full days: Optionally, anyone present counts for every meal that day; by default nothing changes.
- Meal polls: Now clearly explained as being for extras only; registration already covers the normal meals.
- Organiser links created for printed QR codes are now explained, including what revoking does.
- Appearance: More contrast for boxes, fields and the selected menu item in all colour schemes.

### Fixed

- Payment: The registration page preview follows every entry and says which details are missing.

<br>

## 0.92.2 – 26 December 2026

### New

- Payment: Own section; enter bank details only once.
- Payment reference: You set the prefix; the number is added automatically.
- Monthly backups: Optionally kept for 6 months; off by default.
- Privacy: The retention period in notices updates itself; texts you wrote yourself stay unchanged.
- Deletion: Permanently deleted data leaves older backups too; monthly backups of deleted cons go after about a week.
- After updating: Review your package holiday answers; the app now asks in more detail.
- Guides are more detailed, with pictures.

### Fixed

- Backups: Old backups are reliably deleted; unsubscribes survive restoring.
- Minor fixes to payment, package holiday, board, colour scheme and problem reports.

<br>

## 0.92.1 – 26 December 2026

### Fixed

- Country & law: Plain icon, bank transfer and other payment methods listed separately, draft note now for every country.

<br>

## 0.92.0 – 26 December 2026

### New

- Country: Templates, invoices, taxes and paper size follow your chosen country; your own texts and finished invoices stay.
- Legal matters per con: Payment timing, withdrawal notice and package holiday check; points marked ⚖️ need legal advice.
- Register button: For paid cons, “Register with obligation to pay” after the total price.
- Reporting: Tables, messages and offers can be reported; organisers or admins decide.
- Payment methods: Bank transfer, PayPal, Wero or your own; organisers still record payments.
- Switzerland, UK, USA: Own bank fields and tax details; bank matching also reads Barclays, Lloyds and Chase.
- Invitations: Individual recipients can be deselected.
- Documents: Background for each country and a template for the UK risk assessment are in docs/Rechtsraeume.md (German).

### Fixed

- Minor fixes to registration, English texts and recipe printouts.

<br>

## 0.91.3 – 26 December 2026

### New

- Allergies: A clear note asks people to tell the organisers about severe allergies directly, even if the field is empty.

### Fixed

- Kitchen without names: No allergy is lost any more, such as the strawberries in “nuts or strawberries”.
- Kitchen without names: Names typed into entries are also hidden when printing from Management, where recognised.
- Recipes: Now “no allergens detected”, with a reminder to check the packaging; one English question is fixed.

<br>

## 0.91.2 – 26 December 2026

### Other

- Templates: They are not legal advice; you confirm before inserting that you will check the text. Saved texts stay as they are.
- After updating: Newly inserted templates start with a line in [brackets] that you must delete once checked.
- Minor: “Not tax advice” is clearer, also on the income statement and tax data; short messages use full width on phones.

<br>

## 0.91.1 – 26 December 2026

### Fixed

- My plan: Changes to room, time or meals appear by themselves, and distant dates are shown in days.
- Board: “Open a table” fits its button, and a locked page no longer keeps checking.
- Registration: Switching language keeps your entries; supervisor name updates, and surnames distinguish shared first names.
- Colour scheme: Only the small preview changes before saving; on the home page the choice applies at once.
- Search: “Jump to …” and the log find both German and English terms.

<br>

## 0.91.0 – 26 December 2026

### New

- Board: Games in progress are a slim row at the top of the day; tap to open the full card.
- Colour schemes: 17 presets with three colours, also selectable yourself; existing schemes look a little different.
- Preview: Shows light and dark with signal colours and warns if your own colour is too similar.

### Other

- Warnings have the same colour in every colour scheme.

<br>

## 0.90.1 – 25 December 2026

### New

- Messages about placeholders, subject or username now appear next to the field.
- My registration: Amounts set by hand by the organisers are labelled.

### Fixed

- On phones: Long names in the registration list wrap, and the first-con hint uses the full width.

<br>

## 0.90.0 – 25 December 2026

### New

- Kitchen link: Admins create a view-and-print link per con, with or without names, revocable.
- Kitchen printout shows the total and counts a person with several entries once.
- Payment: Record refunds without cancelling; confirmation email when participants edit.
- Management: Permissions overview in the guides, draft status visible, more errors at the field.
- Chat: Links can be tapped; rules explainers can write in the table chat.
- Security: The browser only runs the app’s own scripts.

### Fixed

- Access: Access email links, admin invitations and archived cons work again.
- Money: No reused invoice numbers; Excel statements, amounts like “1.000,50” and two VAT rates work.
- Minor fixes to registration, rooms, meals, shopping list and search.

### Security fixes

- Revoked links: Organiser and kitchen links stay revoked, even after restoring an older backup.

<br>

## 0.88.11 – 25 December 2026

### New

- Kitchen: “Print without names” shows only the number of people for allergies, vegan and vegetarian.

<br>

## 0.88.10 – 25 December 2026

### Fixed

- On phones, long error messages in the save bar now use the full width.

<br>

## 0.88.9 – 25 December 2026

### New

- Changed permissions: Setting up the con and registration, prices, amounts, invoices and invitations are admin only.
- Organiser links still cover tables, list with “paid”, arrivals, rooms, meals, programme and mail; old links work.
- Kitchen: Matching allergies and diets are grouped with a count.

### Fixed

- Minor fixes: notice sheet and QR codes work without https again; payment info, programme times and organiser links.

<br>

## 0.88.8 – 25 December 2026

### New

- Moved games: If a game is moved or deleted or someone is removed, those affected get a notice, also by push if enabled.
- Rules explainers: If someone pulls out, the whole table is told; invitations arrive immediately.
- Board: Better start time suggestions and clearer errors; flea market and wishes show the list first.
- Ease of use: Enter sends messages, text links are easier to tap, and “My meals” comes before meal times.

### Fixed

- Board: No more jumping on reload, the correct day after midnight and no missed changes.
- Admin sign-in: Attempts without a password no longer lock you out.
- On phones: Half-filled forms survive rotating the device; minor display glitches fixed.

<br>

## 0.88.7 – 24 December 2026

### Fixed

- Lost connection: Instead of crashing or giving a false result, such as on invoice checks, pages now say there is no connection.

<br>

## 0.88.6 – 24 December 2026

### New

- Admin sign-in: You can sign in as admin directly from Management or the participants-only page.
- Long cons: Consecutive days are shown as a range, and from a week on the Kitchen also shows the date.

### Fixed

- Free registration no longer mentions payment, and without email sending no emails are promised.
- Without HTTPS: Copying, bank matching and tax data work, and the app explains why notifications do not.
- Registration form: Without any room type, only day guests are offered.
- Minor fixes to problem reports, fast clicking on the home page, Overview and the log.

<br>

## 0.88.5 – 24 December 2026

### New

- Update notice: The main admin sees “Update available” at the top and can hide it until the next version.

<br>

## 0.88.4 – 24 December 2026

### New

- Long cons: Beyond 7 days, every day shows its date, and “Open a table” lists days week by week.

### Fixed

- Board on phones: The day bar can be swiped, and without any rooms you get a text field instead.

<br>

## 0.88.3 – 24 December 2026

### New

- Footer: The board shows “Con-Verwaltung” with the version number and a link to the GitHub project.

### Other

- Name: The app is called Con-Verwaltung again for now; addresses, data and settings stay, nothing to do.

<br>

## 0.88.2 – 24 December 2026

### New

- Footer: The app name and version number appear at the bottom of the board.

### Fixed

- Reminders before your games now arrive on iPhones too.

### Other

- Guides updated to match the app.

<br>

## 0.88.1 – 24 December 2026

### New

- Update notice: “Back up now” only creates the backup; downloading is optional and has its own button.

### Fixed

- After updates pages no longer stay blank; they reload by themselves, and brief glitches are not reported as problems.

<br>

## 0.88.0 – 23 December 2026

### New

- Email sending: “Check connection” tests the Google script; admins see why sending failed.
- Updates and menus: Back up first, then update; the “show all” option is gone and all sections are visible.

### Fixed

- Google script: The key is remembered when you copy the code, so the app is no longer locked out.
- Email outage: Emails and requests now wait until sending works again instead of failing.

### Other

- Name: From 0.88.0 to 0.88.2 the app briefly had a different name; addresses, data and your site name stay.

<br>

## 0.87.1 – 23 December 2026

### New

- Expired sign-in link: “Send new link” goes straight to the email address on file.
- Fresh link: Anyone away for a week gets a new one once, a week before the con; this can be switched off.

### Fixed

- Sign-in links: Everyone on one Wi-Fi was limited to five per hour; the limit is now per email address.
- Texts no longer mention passwords sent by email or menu items that do not exist.

### Other

- Database: A small addition runs by itself when you publish.

<br>

## 0.87.0 – 23 December 2026

### New

- Backups: Automatic every night, kept 7 days, can be downloaded and restored.
- After updating: Download a backup before every update; if your privacy text came from the template, use “Add to text”.
- Bin: Organiser deletions are kept 30 days; self-deletion is immediate, including from backups.
- Access: The access email link signs you in (14 days); a password is optional.
- Data access report: Participants request their own, sent at once or after an admin check, only to the address on file.
- Payment: QR code for bank transfers (euros only) and bank statement matching (admins only).
- Problems and time zones: Admins see problems in the app; each con can have its own time zone.
- Finances: Income statement, ledger and DATEV export; refunds cannot exceed the amount received.

### Fixed

- Instalments count on their own date; before, they could fall in the wrong year and expire too early.
- Minor fixes: Push messages, expired sign-in and zooming on iPhone.

### Security fixes

- Data access report: With identical names it could contain the other person’s details.
- Live updates: No access keys in the address any more; private notices only reach the person’s own device.

### Other

- Testing: Browser tests for all pages (docs/Entwicklung.md).

<br>

## 0.86.3 – 23 December 2026

### New

- Failed access email: The registration shows “Check email”; once corrected, it is sent automatically.
- Selected con is highlighted in its own colour on every page.

### Fixed

- Companion access emails: No endless resending, none lost when the quota is tight, only affected addresses get mail.
- Daily quota is used fully, and table chat shows the latest messages even beyond 300.

### Security fixes

- Mail to strangers: After confirmation, only a few addresses and people can be added per day via “My registration”.
- “Forgot PIN” links expire when the PIN changes or the email address is changed or removed.

<br>

## 0.86.2 – 23 December 2026

### New

- Companions: With their own email address they get their board account directly, also if added later.
- Account: Once a person has a password, only admins change the address; existing accounts are reused.
- My registration shows each companion’s address and where access is sent.

### Fixed

- Access email now says who registered you instead of referring to “your payment”.
- Duplicate accounts from a simultaneous email and click are prevented.

<br>

## 0.86.1 – 23 December 2026

### New

- Meal poll: “No, thanks” hides it from the top; you can still change your answer under “Info”.

### Fixed

- PIN reset failed for names of 8 or more characters; people in two registrations keep their access.
- Emails: Access emails no longer get stuck; archived cons and disabled modules send no invitations.
- Minor fixes: New con templates, colour scheme, legal notice, log search, meal poll and the invite button.

### Security fixes

- Other people’s accounts: “Onto the board” no longer opens accounts with a password or from another registration.
- Password: Setting it for the first time signs out other devices; old set-password links expire after a change.
- Admin sign-in: After 30 failures the name is locked for an hour; the setup code or a new invitation link unlocks it.
- Closed board: Without sign-in you cannot find out who attends; with open access, name and PIN still work.
- Live connections of old devices end after a new PIN or after removing a companion.

<br>

## 0.86.0 – 23 December 2026

### New

- Table buttons are the same everywhere: join or waiting list, plus icons, with rarer actions behind “⋯”.
- Meal poll: Once answered it leaves the top; you can change it under “Info”.
- Calendar subscription: Explained for Apple, Google, Outlook and Android; you can send yourself the link.

### Fixed

- Accounts: Account holders no longer see a PIN, and PIN users without a table now see their PIN settings.

<br>

## 0.85.3 – 23 December 2026

### New

- Demo: It is now clear that no emails are sent.
- Mass email and invitations: Missing placeholders are listed one per line.

### Fixed

- English: Many error messages appeared in German; they are now translated.
- Minor: Better message for over-long entries and spacing in the invoice details.

<br>

## 0.85.2 – 23 December 2026

### New

- Updates: Settings › System shows the version, update method, GitHub address and the hidden notice.
- Demo admin: Sees the appearance settings read-only, but may change the home page colour scheme.

<br>

## 0.85.1 – 23 December 2026

### New

- No duplicates: Links already in the top bar are removed elsewhere; nothing changes for visitors.
- Settings: The side menu now looks and works like the one in Management.

### Fixed

- Board: Long words in the con name now wrap.

<br>

## 0.85.0 – 23 December 2026

### New

- Top bar: For admins and organisers on every page, with “Cons”, “Settings” and the selected con.
- Switching con: Use the con name and stay in the same section; “new con” is there too.
- Phones: All buttons side by side, the bar hides on scrolling and “Sign out” is in the con menu.
- Organiser link: Helpers see only their con and “Leave”; visitors see no bar.
- Removed: The separate buttons such as back to the board, and the old bar on the board.

### Fixed

- Payment reference is no longer repeated if your text already contains {Verwendungszweck}.

<br>

## 0.84.0 – 23 December 2026

### New

- Waiting list: Ordered by registration time; admins can reorder it. A warning shows when the maximum is exceeded.
- Payment reference: Optionally with the name; invoices show only the number.
- Ease of use: Invalid values flagged at the field, settings reorganised, turbo mode explained simply.
- Invitations and board: Only past cons can be chosen; the PIN message now has a link.

### Fixed

- On phones, the sign-in window is no longer cut off.

<br>

## 0.83.0 – 22 December 2026

### New

- Colour scheme: Nine two-colour combinations per con and for the home page; single colours remain.
- Tweaks: Colour swatches instead of a list, stronger print tones, two-colour logo, clearer clock icon.
- Demo: The demo con uses the sky and mint scheme.

<br>

## 0.82.3 – 22 December 2026

### New

- Report a bug / wish: Optional email address that replies go to directly.
- Set up registration: The card now says it is the registration period, not the con dates.

### Fixed

- Colour scheme: Profit & loss and other areas follow your colour; red now only means a loss.

<br>

## 0.82.2 – 22 December 2026

### New

- Announcements: Existing ones are in their own card for what is currently on the board, in gold with a megaphone.
- Programme: Items are green rows with the time, grouped by day.

<br>

## 0.82.1 – 22 December 2026

### New

- Con location: Several lines allowed; {Con-Ort} keeps line breaks or uses commas within a sentence.
- Modules: Sections start collapsed, and your choice is remembered per device.

### Fixed

- Preview and registration: The preview note stays at the top, and occupancy and price share a line.

<br>

## 0.82.0 – 22 December 2026

### New

- Profit and loss: Per con and for all cons, with expenses, printable (docs/Ausgaben.md).
- Clearer layout: More compact Management and board; games show who is bringing them and how often.

### Fixed

- Amounts: Helper switch and simultaneous changes calculate correctly; changing rate warns about old invoices.
- Payment off: The finance overview then counts no outstanding amounts.
- Minor fixes to invoices, registration, board and English texts.

### Other

- Database: A small addition; existing data is unchanged.

<br>

## 0.81.0 – 22 December 2026

### New

- Helper, free: The switch now applies to each person. Helpers pay nothing, the others in the same registration pay as usual.
- Amounts: Invoices, lists and notice mail count each person, and an outdated invoice is flagged.
- Helper invitation: Only the invited person is free. Companions pay until the organisers mark them as helpers too.
- Existing helpers: Their registrations stay free.

<br>

## 0.80.0 – 22 December 2026

### New

- Expenses: Can be switched on per con. Admins record open and paid costs with copies of receipts. The first expense locks the currency of the instance.
- Finance overview: Balance, categories and a helper section. Waived fees are not expenses. The ZIP also contains expenses and receipt copies.
- Retention: Check the period before the first entry. Switching it off or deleting the con does not remove these records.

<br>

## 0.79.4 – 22 December 2026

### New

- Small things: More room under “Your PIN”, the live demo is linked in the README.

<br>

## 0.79.3 – 22 December 2026

### New

- Finding players: If several people looking for a game fit your table, you choose whom to invite.

### Fixed

- Room view: If a floor plan image does not load, the tables appear as tiles.

<br>

## 0.79.2 – 22 December 2026

### New

- Board: “Rules explainer needed” now stands out clearly.

<br>

## 0.79.1 – 22 December 2026

### New

- Demo: Shows the new features and rebuilds itself after the update.

<br>

## 0.79.0 – 22 December 2026

### New

- Finding a rules explainer: Mark a table “Rules explainer needed”; others sign up with “I'll explain the rules”, even without playing.
- Rules explainers: Everyone at the table is notified. The explainer sees the slot in “My plan” and in the calendar subscription.
- Switches: Both fields are off at first and found under Board › Game rooms & tables.
- Management: “Games & flea market” can be viewed, changed and deleted there.
- Also: “The Werewolves of Millers Hollow” in quick pick, clearer notice and meal plan, admins show last activity.

### Fixed

- Data after the con: The four deletion steps remove the same data in any order, and deleted areas do not fill up again after the con.
- Delete registration data: Now also removes payment method and receipt, preferred usernames and links from mass emails.
- Small things: Singular and plural are right, the notice fits on the page, the overview counts people instead of registrations there.

<br>

## 0.78.0 – 22 December 2026

### New

- Editing registrations (admins only): Change days, room type, meals, names, email and people. The new amount shows first; a fixed one stays.
- Notice mail: “Save and write notice” prepares a before-and-after mail to check. Warnings cover capacity, invoice, payment and room.
- Invoices: The list comes first, as cards on phones. Invoices now appear in the log too.
- Interface: Board, a four-step registration, home page, overview and menus are clearer.

### Fixed

- Invoices: A prefix without {JJJJ} no longer blocks the new year, an invoice can only be cancelled once, 0% tax can be saved.
- Interface: No German leftovers in the English log, better contrast, nothing cut off on narrow phones, notes show above windows.

<br>

## 0.77.3 – 22 December 2026

### Fixed

- Con-Verwaltung settings: The word “null” no longer appears above the section headings.

<br>

## 0.77.2 – 19 December 2026

### New

- Demo: Even admins cannot switch on the database turbo there, only switch off a running one.

<br>

## 0.77.1 – 19 December 2026

### New

- Turbo: Both modes are explained, and the current state is listed first with a tick.
- Duration: One-hour test, 1 to 14 days, or unlimited until switched off. Running periods stay as planned; off is still the default.

<br>

## 0.77.0 – 19 December 2026

### New

- Settings › System: Brings together performance, email, language, admins and log. Old links still work.
- Database turbo: Off by default, admins can switch it on for a few hours. Heavier use can exhaust the free daily quota.

### Other

- After updating: With your own Wrangler configuration, set the schedule to `*/2 * * * *` so that the extra mail runs happen too.

<br>

## 0.76.0 – 15 December 2026

### New

- Invoice preview: Open a draft PDF without an invoice number, currency lock, archive copy or email.

<br>

## 0.75.0 – 15 December 2026

### New

- Currency per instance: Admins choose EUR, USD or GBP; the start value is EUR. Open amounts are not converted when you switch.
- After updating: Before changing currency, settle open payment requests and reload any open pages.
- Currency lock: The first payment, payment record or invoice locks the currency for good, even after cancellation or deletion.
- Invoice items: With a service period and editable. Your own gross prices must add up to the registration amount; tax rates can be overridden.
- Deposit: One deposit invoice per registration, deducted on the final invoice. To correct it, cancel the final invoice first.
- Tax details: Note on section 19 German VAT Act, UK VAT with a GBP rate, US tax rates. Organisers check rate and liability; no e-invoice.
- Archive: PDFs are stored unchanged and checked. A lock per con protects payment records from deletion.
- Tax office ZIP: Now with line items, payment history and checksums. No mixed currencies and no automatic bank matching.
- Retention: The payment history survives deleting the con and is cleaned up after the retention period, if one is set.

### Other

- After updating: Your own Worker configurations need the compatibility flag `nodejs_als`.

<br>

## 0.74.0 – 15 December 2026

### New

- UK and US invoices: New optional account fields (sort code, routing and account number) with checks. Old control codes stay valid.
- VAT warning: A UK invoice with VAT but no VAT number raises a warning but blocks nothing.
- Tax office export: For the UK and USA with English headings, number and date formats.

<br>

## 0.73.3 – 15 December 2026

### Other

- Licence: The contact for commercial licences is now con@jpfa.eu.

<br>

## 0.73.2 – 15 December 2026

### Other

- Licence: Commercial usage licences are available on request (via GitHub). The PolyForm Noncommercial 1.0.0 licence text is unchanged.

<br>

## 0.73.1 – 15 December 2026

### Fixed

- English: Labels in the invoice module are now translated.

<br>

## 0.73.0 – 15 December 2026

### New

- “Invoices” module: PDF invoices for Germany, the UK and USA with numbering and cancellation. Off at first, switched on per con.
- Sending invoices: View, print, email with PDF (automatically if you like) or download under “My registration”.
- Protection against forgery: Every invoice is signed and can be checked on a verification page via QR code.
- After updating: To email invoices through Google Apps Script, paste in the new script and deploy it again.
- “Data for the tax office”: A ZIP per con with summary, payments and invoices, also for deleted cons. The records are kept.
- Retention period: With a period in years, old records are deleted automatically at year's end; without one, never.
- Privacy: New placeholders for invoice details and retention; the data access report lists billing address and invoices.
- Wording: “Confirmed” is now “Place confirmed” everywhere.

<br>

## 0.72.2 – 15 December 2026

### New

- Room suggestion: Children go with their supervisor, families share a family room. Wishes and reasons are explained better.

### Fixed

- Management: The focus outline on “Jump to …” is no longer cut off.

<br>

## 0.72.1 – 15 December 2026

### New

- Texts: Underlining in the editor, and the placeholder box can be collapsed.

<br>

## 0.72.0 – 15 December 2026

### New

- Text editor: Format info text, privacy and payment info with buttons. Existing texts stay valid; emails get plain text.
- Preview: “Preview: how participants see it” shows the registration page with your draft, without sending anything.

<br>

## 0.71.0 – 15 December 2026

### New

- Appearance: Choose system, light or dark; the browser remembers it.
- Usability: Better contrast, more room on small screens, more accessible.

<br>

## 0.70.0 – 15 December 2026

### New

- Recipes in English: All 20 supplied recipes follow the language. Your own and adapted ones stay as written.
- Clock change: A warning for times that do not exist because of the clock change.

### Fixed

- Payments: Records are kept when single registrations are deleted too; after a refund only the remaining credit counts.
- Registrations and rooms: Waiting-list limit and total occupancy are right, simultaneous changes no longer cause duplicates.
- Board and management: Late replies no longer overwrite newer data; missing English texts added.

<br>

## 0.69.1 – 15 December 2026

### Fixed

- English: Times from the server, such as when registration opens, now appear in English.

<br>

## 0.69.0 – 15 December 2026

### New

- English: Management, print pages and kitchen are fully translated; what you typed stays as it is.

### Fixed

- English: Small German leftovers removed.

<br>

## 0.68.6 – 15 December 2026

### Fixed

- English: Names and texts you entered are no longer translated as well (e.g. a room “Fisch” as “Fish”).

<br>

## 0.68.5 – 15 December 2026

### Fixed

- Editing at the same time: Outdated pages no longer overwrite rooms, tables, quick pick and meal plan but warn you.
- Companion added later: They now get their access by email.
- Meals and invitations: Switched-off polls vanish from “My plan”, the “no more invitations” link in old emails still works.
- Management: Ticks for “Paid” or “Arrived” no longer jump back, and the depth field in the room sketch works.

### Security fixes

- Blocked organiser link or removed admin: An open live connection to a closed board is now ended.

<br>

## 0.68.4 – 15 December 2026

### New

- Allergen suggestions: More cheeses and baked goods are recognised.

### Fixed

- Direct messages: Participants with an account are no longer rejected as “no phone”.
- Recipes: Renamed ingredients no longer keep the old allergens.
- Inputs: Live updates no longer throw away what you are typing.
- Privacy: Cooking and ordering details are deleted with the person and appear in the data access report.
- Organisers and log: Organisers can save new text templates; half-finished admin logins are no longer logged as signed in.

### Security fixes

- Password link: It no longer bypasses two-factor sign-in and ends all old sessions. Please update.
- Password change and two-factor: Other devices are now signed out of the board too.
- Forgot PIN: Made-up names no longer use up the daily email quota.

<br>

## 0.68.3 – 14 December 2026

### Security fixes

- Spreadsheet exports: Text starting with =, +, - or @ no longer runs as a formula in Excel.
- Text templates and recipes: Only admins may change, hide or delete them; organisers can still add new ones.
- Demo: Visitors cannot send notifications to other people's devices or see the names of real admins.

<br>

## 0.68.2 – 14 December 2026

### Fixed

- Moving dates: Only admins may bring the end far forward, with confirmation. If automatic deletion is on, please update.
- Registration settings: An outdated page no longer resets prices and whether registration is open.
- Emails: If no email goes out, the old links for invitation, confirmation and waiting list stay valid.
- Table waiting list: Simultaneous requests no longer overfill it.

<br>

## 0.68.1 – 14 December 2026

### Fixed

- Game tables: Simultaneous games no longer take the same table at the same time.

### Security fixes

- Organiser link: Only admins may now archive a con or set it to draft.
- Notifications: Push goes only to the browsers' services; the 10 newest devices per person are kept.

<br>

## 0.68.0 – 14 December 2026

### Fixed

- Additional payment: If a paid registration gets dearer, the rest now shows as open, with a button and in emails.
- After updating: Check registrations changed after payment; otherwise the current amount counts as paid.
- Simultaneous registrations: No more overbooking or duplicate addresses.
- Small things: A wrong Google key is spotted; if no email goes out, the old link stays valid.
- Payment records: They are now kept on deletion (Settings › Payment records). Please update.

### Security fixes

- Lockouts and contact form: Simultaneous requests no longer bypass lockouts; limits follow the daily email maximum.

<br>

## 0.67.0 – 14 December 2026

### New

- Payment info: The payment reference placeholder inserts each registration's own reference.
- English placeholders: German and English names work, even mixed.

### Fixed

- Texts: Long privacy texts no longer freeze the English view.

<br>

## 0.66.1 – 14 December 2026

### New

- Location & dates: Menu and headings now name the location first.

<br>

## 0.66.0 – 14 December 2026

### New

- Contact form: Appears with a receiving address in the legal notice, limited to 30 messages a day, nothing stored.
- After updating: For replies to go straight to the writer, a Google account needs the new script.
- Con location: Can be entered when creating a con; {Con-Ort} inserts it into texts and the privacy template.

<br>

## 0.65.0 – 14 December 2026

### New

- Privacy template: 13 places fill in from your settings. With your own SMTP server, enter the provider yourself.
- Older texts: “Insert placeholders” replaces unchanged template passages.
- Only a suggestion: The template is not legal advice, check the text yourself.

<br>

## 0.64.1 – 14 December 2026

### New

- Invitations: The figures in the status view are now filter buttons.

### Fixed

- Inviting by hand: Missing names for name placeholders are flagged while typing, and then nothing is sent.

<br>

## 0.64.0 – 14 December 2026

### New

- Deleting unused accounts: After 1 to 5 years, off by default, with a warning. Accounts with an upcoming registration stay.
- Last active: Using the board and new registrations count too; signed-in accounts count as active after the update.
- Privacy template: New account deletion placeholder; the access email names the period too.
- Private gatherings: The privacy notice and legal notice can be switched off.

<br>

## 0.63.0 – 14 December 2026

### New

- Legal notice: One text for all cons under Settings, with a template. It appears as a link at the bottom and at /impressum.

<br>

## 0.62.0 – 14 December 2026

### New

- Calendar subscription: If your calendar fetches regularly, needless calendar buttons disappear. “My plan” shows the last fetch.

<br>

## 0.61.0 – 14 December 2026

### New

- Time format: Admins choose 24 hours (default) or 12 hours with AM/PM, applied on all pages and in emails.
- Meal times: As a time or a range; “My plan” and the calendar no longer show an invented hour.
- Also: Tidier board, flea market offers can be edited, rare settings are named more clearly.

### Fixed

- Filters: “Mine” together with “Free places” shows your games that still have places.
- No end time: Such entries show as a point in time; older ones keep the hour until you clear the end.
- Phones: The board's filter buttons sit two side by side.
- English: Room names and your own fields stay untranslated, more translations added.

<br>

## 0.60.2 – 14 December 2026

### New

- Straight to the task: Searching for name badges, room allocation or incoming payments takes you there. The search books nothing.

<br>

## 0.60.1 – 14 December 2026

### New

- Management: Menu and notes follow the modules that are switched on.
- Jump to: Also finds tasks such as check-in and names switched-off modules.

### Fixed

- Phones: The setup wizard fits narrow screens.
- Registration form: Without a chosen rate it shows a base price still to be completed instead of a total.

<br>

## 0.60.0 – 14 December 2026

### New

- “Prices & payment” module: Off means a free con with access on confirmation. Saved prices are kept.
- “Rooms & tables” module: Can be switched off; saved rooms are kept.
- Management: Rarely used switches are hidden; “Show all settings” brings them back.

<br>

## 0.59.0 – 13 December 2026

### New

- First setup: Only code, name and admin access, then a skippable wizard in five steps.
- Home page: Open setup steps are shown and can be reached under Settings.
- New con: A wizard with three questions on modules, templates and a date preview.

<br>

## 0.58.2 – 13 December 2026

### New

- Small things: Smaller demo bar, “ae” works in search, room plans need tables first.

### Fixed

- Draft: Rate and diet are no longer silently pre-filled and must be chosen again.
- Registration form: The list of missing details also appears for just one and is visible on phones.

<br>

## 0.58.1 – 13 December 2026

### Fixed

- Phones: Buttons and date fields no longer overlap or stick out.
- To do: The board note now appears only if really nobody can get in.

<br>

## 0.58.0 – 13 December 2026

### New

- New modules: “Programme”, “My plan & calendar”, “Quick pick” and the template “Lean: game tables only”.
- Session expired: You can sign in again while saving, and your input is kept.
- Management: “Jump to …”, the last page reopens, history with filters and undo.
- Registration form: A list of missing details and a draft on the device, without diet or allergies.
- Room view: Rooms without a plan as table lists, status readable without colour, join directly at each game.

<br>

## 0.57.0 – 13 December 2026

### New

- Room sketch: Draw rooms right in management, with tables, doors, windows and labels.
- Programme between tables: Programme items appear as banners at the right time.

<br>

## 0.56.2 – 13 December 2026

### New

- Room view: Several plans shown one below another, crowded table markers are offset.

### Fixed

- Change history: Automatically added default values no longer count as changes.

<br>

## 0.56.1 – 13 December 2026

### New

- Change history: In English and with clear field names.
- Room view: Rooms without a plan appear as a short note.

### Fixed

- No silent overwriting: Outdated pages report that something changed and offer to reload.

<br>

## 0.56.0 – 13 December 2026

### New

- Room plans: Upload a picture per room and place the tables on it; the board shows free and full tables.

<br>

## 0.55.0 – 13 December 2026

### New

- Change history: Admins and organiser links see changes to settings and can restore them.
- Limits: Modules and some questions only admins can restore; emails, payments and deleted data cannot be undone.
- Comparing cons: Figures of the last six cons side by side, also as CSV.
- Find a game: A free field for your own style of game.

<br>

## 0.54.1 – 13 December 2026

### New

- Find a game: Up to 6 time slots at once.

### Fixed

- Board: Choosing your meals no longer hides all tables; organisers can edit other people's games again.
- My plan: Answers to meal questions add to your meals instead of pushing others out.

<br>

## 0.54.0 – 13 December 2026

### New

- Room view: Tables per room, free, partly taken or full, by day and time.
- Table view: A tile or link shows what is on at a table, with a button to start a game there.
- Room per table: Each table can be assigned to a room.
- Printing: Table tents with QR code; the notice has no sign-in box.
- Finding players: New module: “I'm looking for a game”, with matching tables and invitations.
- New fields: Difficulty and “I'll explain the rules”, both optional.

### Fixed

- Statistics: On the first visit the con days are right straight away.

<br>

## 0.53.0 – 13 December 2026

### New

- Favourites: A star next to the game name, same as “I want to play”.
- Notifications: New table, free place and reminders before games can be chosen, off at first.
- Offline: Plan and info show the last state; they are deleted on sign-out or 14 days after the con.
- Privacy: The template and data access report name favourites, notifications and device data.

<br>

## 0.52.0 – 12 December 2026

### New

- Programme: Organisers enter items; they appear in Info, “My plan” and the calendar.
- My plan: A timeline per day with tables, meals, programme and own appointments that stay on your device.
- Calendar subscription: A secret link per person, renewable or switchable off. Also ends on cancellation, deletion or with the con.
- Also: Language button with flag, overlap check covers the programme, privacy template names the calendar key.

<br>

## 0.51.0 – 12 December 2026

### New

- Saving figures: Before data or a con is deleted, figures without names are saved; small values show as “< 3”.
- Deletion comes first: If saving fails, deletion happens anyway.
- Viewing figures: Under Settings, also for deleted cons, and deletable one by one.

<br>

## 0.50.0 – 12 December 2026

### New

- Overview: Tiles with numbers on registrations, payments, rooms and meals; tap to go there.
- To do: Open points at a glance; email and deletion-period points are only visible to admins.
- Con templates: Dates are shifted instead of cleared, with a preview; meal plan and contacts come along.
- Save as template: Admins only, without personal data; it survives deleting the con.
- Notice: Contacts are now saved.

### Fixed

- Phones: The management header wraps.

<br>

## 0.49.1 – 12 December 2026

### New

- English privacy template: The version matching the interface language is inserted. The German version prevails.

<br>

## 0.49.0 – 12 December 2026

### New

- Pre-check: Before publishing, a dialog shows what is missing. You have to tick critical points.
- Deletion periods in privacy text: New placeholders insert the dates; older texts can be converted.
- Overlaps: Based on start and length, with a “Join anyway” button; meal times count too.

### Fixed

- English: Small translation errors fixed.

<br>

## 0.48.0 – 12 December 2026

### New

- English: All pages, print views, messages and emails are now available in German and English.
- Choosing a language: Admins set the language for everyone; each person can switch it at the top on their own device.
- Emails: Emails from the organisers use the language for everyone, those you trigger use yours. Your own texts stay unchanged.

### Fixed

- Demo: The demo bar updates after signing in and out.

<br>

## 0.47.0 – 12 December 2026

### New

- Automatic deletion: Each deletion step after the con can run automatically 1 to 365 days after the con ends.
- Admins only: Switching it on needs two confirmations. New cons from a template do not copy this setting.

<br>

## 0.46.0 – 9 December 2026

### New

- Settings: Everything that applies to the whole instance is now on its own “Settings” page.
- Management: New food group, shorter explanations and a tidier home page, meal plan and registrations.
- Board: Clearer bar, game list and info; the admin bar is now called “Management”.
- Registration page: Shorter; you choose your username only when setting your password.

<br>

## 0.45.1 – 9 December 2026

### New

- Registrations: New overview with figures and clearer filters, which also fit on phones.
- New labels: For organisers, registrations still open are now “To decide”, registered ones are now “Confirmed”.

<br>

## 0.45.0 – 9 December 2026

### New

- Demo mode: You can run a separate demo instance using the Cloudflare secret “DEMO_MODE”. Without it nothing changes.
- Demo rights: Only real admins can do sensitive things there, such as deleting cons or managing admins and email.
- Demo content: Sign-in without password and a fresh sample con every night; emails go to the “Demo outbox”.
- Room plan: The room choice now says that normal beds are full and only extra beds remain.

<br>

## 0.44.0 – 8 December 2026

### New

- Table list: You can create tables and pick one when opening a game. A table holds only one game at a time.
- Game titles: Spellings with umlauts, ae or ß count as the same game; duplicate wishes are merged.
- Game wishes: While typing you see whether a game has already been wished for or is being brought.

<br>

## 0.43.1 – 8 December 2026

### New

- “Game rooms & tables”: Reorganised; the settings for opening and joining games are now there.
- Switches: “Join only during the con” and “Long games for everyone” now mark the current position.

<br>

## 0.43.0 – 8 December 2026

### New

- Rates: Up to 20 discounts of your own (percent or amount), shown as a separate line, never below €0.
- Changing a rate: Organisers can change the rate of a registration; the amount is recalculated unless set by hand.
- Gender and smoking: Admins can switch off these questions in the registration.
- Long games: Games can run over several days; organisers and admins can open them, or everyone if you allow it.
- Game wishes: New module for wishing and voting, with a message when someone brings the game.
- Other: Game notes up to 1500 characters; privacy template now covers rates and game wishes.

<br>

## 0.42.4 – 6 December 2026

### Fixed

- Draft: Admins and organisers can view the registration page of an unpublished con again.

<br>

## 0.42.3 – 6 December 2026

### New

- Management: A link at the top takes you to the list of all cons.

<br>

## 0.42.2 – 6 December 2026

### Fixed

- Draft: Admins and organiser links can open tables there.
- Open a table: A wrong day can no longer be preselected while the board is loading.
- Registration: If the privacy box or the invitation answer is missing, the page now jumps to that field.

<br>

## 0.42.1 – 6 December 2026

### New

- Organiser note: A hint reminds you that the person can read the note through a data access report.

<br>

## 0.42.0 – 6 December 2026

### New

- Placeholders: A preview shows the value and position before you insert it.
- Data access report: Admins can view and send everything stored about a person (Art. 15 GDPR).
- Privacy text: Open [gaps] are highlighted and you can jump to them.
- Privacy template: Now mentions that people can request a report of their data.

### Fixed

- Name badges: Letters such as g or p are no longer cut off at the bottom.

<br>

## 0.41.0 – 6 December 2026

### New

- Privacy template: Insert it with a button; open gaps in [brackets] are shown.
- Renaming: Admins can change the name of the Con-Verwaltung on the home page.
- Bug reports: Your sender name is remembered on the device.

<br>

## 0.40.0 – 6 December 2026

### New

- Placeholders: Info, privacy and payment texts fill in details such as dates or prices, also in emails.
- Typos: Unknown placeholders are rejected when saving.
- Privacy template: Uses placeholders, so you no longer have to enter name and dates every year.
- Mass email: New email preview with a sample person.
- Two-factor: Now optional by default for participant accounts. Saved “off” or “required” settings stay.
- Name badges: All names in one font size where possible.

<br>

## 0.39.0 – 6 December 2026

### New

- Invitations: Several reminders, import from Excel or CSV, email preview and a choice of earlier cons.
- Registrations: The figures are clickable and filter the list.
- Room wishes: Admins can switch off the preferred room-mate field.
- Deleting after the con: Four separately confirmed steps, new ones for sensitive data and private messages.
- Privacy template: Updated, with a separate deletion period for sensitive data and private messages.
- Board: Up to three custom fields when opening a table; organisers can change board names.
- Name badges: You choose whether name, nickname or both are printed large.

<br>

## 0.38.4 – 6 December 2026

### New

- Table card: The start time now stands out more.

<br>

## 0.38.3 – 6 December 2026

### Fixed

- Board dialogues: You no longer lose your input when selecting text.

<br>

## 0.38.2 – 6 December 2026

### Fixed

- New con from a template: The modules of the old con are now copied too.

### Other

- Technical: Development tools for testing updated.

<br>

## 0.38.1 – 5 December 2026

### New

- Registration: A status line shows what participants currently see; warning if a room price is missing.
- Registration page: With a closed board, the board link only appears once you have access.

### Fixed

- Calendar link: Works without signing in again and contains only that one game.
- New con from a template: The old free cancellation deadline is no longer copied.
- Modules switched off: Food, participant accounts and invitations no longer show their questions and hints.
- Overnight stays: If no longer offered, existing registrations can still be changed.

### Security fixes

- Closed board: Devices without access no longer receive content through the live connection either.
- Draft and archive: The access page no longer reveals a draft’s name; archived cons show as over.
- Development: A vulnerability in the development tools was closed by updating them.

<br>

## 0.38.0 – 5 December 2026

### New

- Username: Participants can choose it when registering and change it later.
- Sign-in only: The board still shows the name according to the con’s naming rule.

<br>

## 0.37.0 – 5 December 2026

### New

- Modules: The board only loads modules that are switched on, and only once access is confirmed.

### Other

- Technical: The modules are now separated more cleanly inside. Nothing changes in how you use it.

<br>

## 0.36.1 – 5 December 2026

### New

- Modules: Dependent modules visibly switch on or off too, after asking you first.

### Fixed

- Closed board: Content no longer flashes up briefly, and the page no longer shows an outdated version.

<br>

## 0.36.0 – 5 December 2026

### New

- Board for participants only: With registration, only registered or added people, organisers and admins see the content.
- Tables: They are grouped by full hour.
- Update notice: “Don't show again” hides it until the next version.
- Updating: Outdated program files are now removed; your own images stay.

### Other

- Technical: Code sorted by module. Nothing changes in how you use it.

<br>

## 0.35.0 – 5 December 2026

### New

- Modules per con: 14 feature areas can be switched on and off individually; the data is kept.
- Without a board: A con can also use only registration, or only the board.
- Effects: No overnight stays means day guests only, no accounts means an open board, no invitations open registration.
- Rights: Only admins switch modules. If the “Log” module is off, nothing is logged for that con.

<br>

## 0.34.0 – 5 December 2026

### New

- Log: Admins see who changed what and when; old entries are deleted after 12 months (adjustable).
- Participant accounts: Reset or delete several at once; registrations and payments are kept.
- Bug reports: New required field for sender and con.

<br>

## 0.33.0 – 5 December 2026

### New

- “Who may register?”: Everyone, only invited people, or invited people first and then everyone.
- Invitations: Each is good for one registration; reminder before opening to all and a resend for lost ones.
- Registrations: Display and filters by invitation.
- Cancellation rule: A free cancellation deadline, shown on pages and in emails, with a confirmation email.
- Refunds: Management shows refunds due; you record the amount paid back.

### Fixed

- Invitations: Newly invited people are no longer greeted as returning.

<br>

## 0.32.3 – 4 December 2026

### New

- Unknown addresses: They now say that the page does not exist instead of showing the home page.
- Accessibility: Screen readers announce the question for each choice in the registration form.

### Security fixes

- All pages: Protection against embedding in other sites and leaking addresses; camera, microphone, location blocked.

### Other

- Reporting security issues: Please report them privately on GitHub.

<br>

## 0.32.2 – 4 December 2026

### Other

- Technical: Automatic checks and update suggestions on GitHub. Nothing changes in the app.

<br>

## 0.32.1 – 4 December 2026

### New

- Recipes: The “makes about …” figure now scales with the number of people.

<br>

## 0.32.0 – 4 December 2026

### New

- Recipe collection: 20 templates plus your own recipes, with allergens, search and printing.
- Cooking and shopping: Add recipes to meals; shopping list and cooking plan with allergens.
- Board: Cooked meals show the dish and its allergens.
- Meals: “None” is now also available for overnight stays.
- Licence: PolyForm Noncommercial 1.0.0, with a link to the source code at the bottom of the pages.

<br>

## 0.31.2 – 4 December 2026

### New

- Cooking team: Search and select confirmed participants, or type in further names.

### Fixed

- Cooking and ordering: Entries by hand only work for a matching type of meal.

<br>

## 0.31.1 – 4 December 2026

### New

- Meal plan and recipes: Clearer on phones and wide screens.

<br>

## 0.31.0 – 4 December 2026

### New

- Self-catering con: For each meal, cook together, order in or everyone for themselves.
- Joining in: Sign up to cook or order; only organisers see order wishes with names.
- Cooking and shopping: Cooking teams, order list, recipes with quantities, printable shopping list and cooking plan.
- Privacy: Cooking and order details are deleted with the registration or board data.

<br>

## 0.30.0 – 4 December 2026

### New

- Meal question at registration: A required question such as lunch on the last day, changeable until a date if set.
- Invitations: A check page shows warnings and a sample before sending.

### Fixed

- Changing a registration: Gender and smoking no longer get lost in the form.

<br>

## 0.29.0 – 4 December 2026

### New

- Organiser links: New links can be shown again; older ones still work but cannot be shown.
- Allergy entries: Admins can delete wrong or joke entries.
- Quick pick: Shorter buttons; your own games can have up to 100 places.

<br>

## 0.28.2 – 4 December 2026

### New

- Room suggestion: “Same registration” now names the registration number and room-mates.

<br>

## 0.28.1 – 4 December 2026

### Fixed

- Home page: Spacing around archived cons corrected.

<br>

## 0.28.0 – 4 December 2026

### New

- Sending email: Besides Google, now your own mailbox (SMTP), Brevo, Mailjet and Mailgun, with instructions.
- Test email: Settings are tested before saving, and error messages tell you what to do.
- Daily limit: Adjustable; passwords and keys are stored encrypted.
- Registrations: By default the list shows everything except cancelled and ghosted.

<br>

## 0.27.0 – 4 December 2026

### New

- Automatic deletion: If switched on, archived cons are deleted with all data after 3 months. Off by default.
- Invitation list: Names and emails of people who agreed are kept even when a con is deleted.
- Consent: Registration asks yes or no to invitations, with nothing preselected.

### Fixed

- Archived cons: Admins can open them again.

<br>

## 0.26.1 – 4 December 2026

### New

- Room plan: Symbols instead of letters for gender and smoking.

<br>

## 0.26.0 – 4 December 2026

### New

- Gender and smoking: Asked for overnight stays; “diverse” only if an admin offers it.
- Automatic allocation: Takes both into account; if no room fits, the person stays unassigned.
- Privacy: These details are deleted after the con; template extended.

<br>

## 0.25.1 – 4 December 2026

### New

- Choosing a room type: The explanation shows “on” and “off” separately.

<br>

## 0.25.0 – 4 December 2026

### New

- Price fields: Only those that match your meal setting are shown.
- Prices: The daily meal surcharge is gone; the update converts old prices to give the same amounts.
- Day guests: “Compulsory” meals are now “always included”; hint if a price with meals is missing.

<br>

## 0.24.0 – 4 December 2026

### New

- Rights: Only admins can now confirm, waitlist, move up and mark as ghosted; organiser links cannot.
- Overnight price: Per room type or one price for all.

<br>

## 0.23.0 – 4 December 2026

### New

- Occupancy and beds: Normal and maximum are separate; organisers can fill up to the bed count by hand.
- Places: No overall maximum any more, but beds and day guests per day.
- Prices: All prices are now under food and prices.

### Fixed

- Changing rooms: The number of beds no longer jumps to 1.

<br>

## 0.22.0 – 4 December 2026

### New

- Places: Overnight stays count by beds, day guests have a daily maximum; the overall figure is optional.
- Beds: A default per room type; individual rooms can differ.
- Waiting list: Has a maximum; once full, registration is closed. Organisers can still add people.
- Without room choice: Registration only asks about overnight stay and preferred room-mate.
- Allocating rooms: You can check and change a suggestion before accepting it.
- Overbooking: Warnings when you confirm more people than there are places.

<br>

## 0.21.1 – 4 December 2026

### New

- Confirmation and waiting list: The chosen button is highlighted and you are warned before overbooking.
- Confirmation email: The payment sentence only appears if money is due.

### Fixed

- Bulk confirmation: Saved as a whole; if it breaks off, nothing changes.

<br>

## 0.21.0 – 4 December 2026

### New

- Quick pick: Managed by organisers and admins; filler games added, up to 16 own games, entries can be hidden.
- New con from a template: Copies the quick pick.

<br>

## 0.20.0 – 4 December 2026

### New

- Three steps: Receipt, then confirmation with payment request or waiting list, then access once paid. Optional.
- Writing an email: Send one person an email straight from their registration.
- Link: The registration link on the device stays valid even if a new email arrives.
- New con from a template: Copies the nicknames-only setting.

### Fixed

- Unknown con address: Says the con does not exist instead of showing an empty board.

<br>

## 0.19.0 – 3 December 2026

### New

- Names: First and last name, shown as “Anna Al.”; nicknames only if you prefer.
- Helpers: A separate tick box with no cost; earlier €0 registrations count as helpers.
- Arrival: A checklist with rooms.
- Allergies and diet: Clearly shown in registrations, kitchen, meal plan and printout.
- Past cons: Archived automatically; only admins see archived ones.

### Fixed

- Invitations: They show the current state of registration.

<br>

## 0.18.0 – 3 December 2026

### New

- Home page: Three sections for current cons, drafts (admins only) and archive.
- Board: Shorter admin or organiser bar with a button to the home page.

### Fixed

- Archived cons: The board no longer reports an error.

<br>

## 0.17.0 – 3 December 2026

### New

- Management: A clearer menu with five expandable groups.

<br>

## 0.16.1 – 3 December 2026

### New

- Printed notice: Adapts to whether the board is for registered people only.

<br>

## 0.16.0 – 3 December 2026

### New

- Board for registered people only: Closed automatically once the con uses registration, or fixed open or closed.
- Adding people: Organisers add helpers and guests without a registration.
- Players: Pick from the list; the signed-in person is filled in already.
- Bug reports: New in Management.
- Button: Now labelled for signing in and notifications.

### Fixed

- Accounts: People with an account are no longer listed as entered without a phone.

<br>

## 0.15.0 – 3 December 2026

### New

- Participant accounts: After payment a link to set a password arrives; the account works for all cons.
- Display name: First name and start of last name, nickname in brackets.
- Account: Forgotten password, change password, sign out and delete.
- Two-factor: Admins set it to off, optional or required.
- Access: Management can resend it, send it to all, and reset or delete accounts.
- Cancellation: Ends access to the con, the account stays; privacy template extended.

### Fixed

- Deleting registration data: Lists no longer hang while loading; deleted entries are no longer counted.

<br>

## 0.14.0 – 3 December 2026

### New

- Text templates and placeholders: For mass emails and invitations, checked before sending.
- Invitations: A complete letter with its own subject.
- Updates: The home page offers to set up the update function.

<br>

## 0.13.3 – 2 December 2026

### New

- Notifications: Easier to switch on, test and switch off.

### Fixed

- Notifications: They are no longer wrongly shown as on.

<br>

## 0.13.2 – 2 December 2026

### New

- Deleting data: Now also possible before the con, with a clear warning.
- Organiser notes: Printed as A4 pages with page numbers.

<br>

## 0.13.1 – 2 December 2026

### New

- Update notice: Takes you straight to GitHub once you have entered your project address.
- After updating: Copies made with the deploy button add the update function via the notice and “Commit changes”.

<br>

## 0.13.0 – 2 December 2026

### New

- Several admins: The main admin invites others, resets their access and removes them.
- After updating: The existing admin is called “admin”; as long as there is only one admin, no username is needed.
- Recovery code: You can create a new one at any time.
- Want to play: Participants can show interest in games that others are bringing.

<br>

## 0.12.0 – 2 December 2026

### New

- Management: More clearly grouped.
- Printing: Lists run cleanly over several pages.
- Meal plan: Enter what is served at each meal.
- Sending email: Set it up on the home page, with a test email.
- After updating: For longer mass emails, paste an existing mail script in again.
- Colour scheme: Automatic or fixed on the home page.
- Two-factor: Offered during setup, with a recovery code.

<br>

## 0.11.0 – 2 December 2026

### New

- Delete my data: Participants delete their registration themselves, unless already paid.
- Printing: Name badges and a participant list by arrival day.
- Under 18: Registration only with an adult supervisor on site (can be switched off).

### Fixed

- Narrow phones: Nothing sticks out beyond the edge any more.

<br>

## 0.10.0 – 2 December 2026

### New

- Registration: With companions, overnight stays, meals, costs, waiting list and cancellation.
- Management: All settings in one place.
- Participants: Payments, room plan, check-in, lists, invitations and mass email.
- Food: Meal plan and kitchen overview.
- Board: Linked with registration, colour scheme per con, notifications.
- Printing: Notice and organiser notes.
- Admin access: Two-factor and forgotten password.
- Privacy: Template and deletion after the con.
- Updates: Get updates through GitHub.
