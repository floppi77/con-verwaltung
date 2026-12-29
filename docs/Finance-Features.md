# Finance features: scope, limits and known errors

[Deutsche Fassung](Finanzfunktionen.md) · As of version 0.98.9, 29 December 2026

Con-Verwaltung is event software with supporting finance features. It calculates with the details you enter.

- [What the app does](#what-the-app-does)
- [What the app does not do](#what-the-app-does-not-do)
- [Responsibility](#responsibility)
- [Step by step](#step-by-step)
- [Known errors in earlier versions](#known-errors-in-earlier-versions)

## What the app does

- It writes PDF invoices from the registration, your prices and the tax rates you entered, numbers them consecutively and creates credit notes.
- It records payments, instalments and refunds.
- It records expenses with receipt and checksum.
- From this it compiles “Profit & loss” and a preparatory cash-basis profit statement.
- It exports everything as PDF, spreadsheets and receipts.

## What the app does not do

- It is not a till and has no technical security device (TSE). For cash you need your own records outside the app or an approved till. In Germany see [section 146a AO](https://www.gesetze-im-internet.de/ao_1977/__146a.html), in Austria [section 131b BAO](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10003940&Paragraf=131b).
- It neither creates nor reads e-invoices (XRechnung, ZUGFeRD). It points out when one might be needed.
- It does no double-entry bookkeeping, no balance sheet and no VAT return, and it sends nothing to authorities.
- It does not check whether your tax rate, exemption or small business status is right. It only stops on open contradictions, such as an invoice with tax although you charge none according to “Country & law”.
- Nor does it check whether you may calculate your profit on a cash basis, whether an expense is tax-deductible or whether your con counts as a package holiday. A category or receipt in the app does not decide this.
- “Profit & loss” only includes attendance fees and the expenses recorded. Grants, drinks sales and refunds from the tax office are missing. The day of payment counts. For recurring payments shortly before or after the turn of the year, German law provides an exception ([§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html), in German); you assign these yourself.
- It does not make sure that you keep records long enough. Businesses in Germany must keep invoices for eight years ([§ 14b UStG](https://www.gesetze-im-internet.de/ustg_1980/__14b.html)); other records can have different periods ([§ 147 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)). Keep copies outside the app as well.
- It has no invoices on which the customer owes the tax, and no VAT of several countries in one business. Each installation uses one currency.
- The margin scheme does not cover accommodation partly inside and partly outside the EU, nor retained cancellation fees. The UK scheme (TOMS) is missing altogether.
- It does not lock closed years. Download the export after every tax filing and keep it.
- It can only print names and addresses on invoices in Latin letters.
- Nobody has audited or certified the app against commercial or tax law requirements (in Germany, for example, the GoBD). Using it does not by itself meet them.

With instalments and several tax rates, one cent can move between the rates within a year. With very small instalments a rate can give up one cent, which the DATEV file shows as a contra entry of €0.01. The total across all instalments is right.

## Responsibility

The app does not provide tax, legal or business advice. How a transaction is treated for tax, which rate applies and whether an exemption is available is your decision as the organiser. Check your settings, invoices and reports for completeness and accuracy before you use them, send them or submit them to an authority. If in doubt, ask a tax adviser.

Before use, an admin confirms in the app that they check this themselves. The notice is there to inform you. It is not a contract and takes no statutory rights away from anyone.

Free use is governed by the [licence](../LICENSE.md) and its rules on liability. Statutory rights for defects and mandatory liability rules are unaffected.

The rules of each country are listed with sources under [Land & Recht](Rechtsraeume.md) (in German).

## Step by step

### Setting up

1. Under **Settings › Country & law**, enter country, legal form and tax status. The app makes suggestions.
2. Set the prices under **Meals & prices** and the payment methods under **Payment**.
3. Switch on **Invoices** under **Con › Modules**. They are off by default.
4. Read the notice that appears and confirm it as an admin. Name, time and version are saved. It applies to all cons and also to “Profit & loss” and “Tax data”. Without confirmation no invoice is created; reports and export stay available. **View the notice** opens it there again later.
5. Enter the **Invoice issuer**. In Germany this includes a tax number or VAT ID.
6. Choose the tax under **Settings for this con**. Accommodation, food, drinks and programme can have their own rates (**Split prices by service**). A rate can be 30% at most. In Germany and Austria the app requires a reason if an invoice contains no VAT or an item is listed at 0%.
7. Use **View sample invoice** to see the result as a PDF and go through it point by point.

### Payments and invoices

1. Enter payments on the registration, with the amount and the day received. Instalments and refunds work too.
2. Create invoices one at a time or with **Create several**. Before creating them you see recipient, amount, tax and a preview.
3. Let automatic invoices wait for your approval. This is the recommended setting.
4. If something is wrong, cancel the invoice and issue a new one. It cannot be changed.

### Changing prices later

1. New prices apply to new registrations. Anyone already registered keeps their price, on the invoice too.
2. If someone later changes their stay, room, meals, rate or payment method, today's prices apply to the whole registration. Correcting a name changes nothing.
3. Payments from earlier months keep their previous tax in “Profit & loss”.

### Changing the tax later

1. If there are payments already, the app asks whether the new tax applies to new payments only or to all payments without an invoice. It shows by how much VAT changes per year.
2. Cancelling an invoice does not by itself change the report. Only a new invoice counts differently, and the app names year and amount beforehand.
3. If you have already filed the year concerned, settle the change with your tax adviser.

### Reports and passing data on

1. Enter expenses with their receipt, including purchases on site.
2. Open **Settings › Profit & loss** and choose a year or a con. You can also print the cash-basis profit statement there.
3. Under **Settings › Tax data**, download summary, spreadsheets, invoices and receipts as a ZIP file.
4. Keep the ZIP file. It shows the figures you filed.

The [guide for admins](Guide-Admins.pdf) explains this in detail with pictures; for expenses see [Ausgaben](Ausgaben.md) (in German).

## What to check before you use the results

1. Look at the sample invoice: issuer, tax number, rates, notes.
2. Check every invoice in the preview. Afterwards you can only cancel it.
3. Compare the payments with your bank account before every tax filing.
4. Go through “Profit & loss” with your receipts before you pass figures on.
5. After an update, read the list below.

## Known errors in earlier versions

An update fixes the error from then on. It does not change details already saved.

| Affected | Error | What to check |
| - | - | - |
| up to 0.98.8 | A refund or a withdrawn instalment could shift the payment day of the remaining payment, even into another year. | Registrations with several instalments and a refund, especially around the turn of the year |
| up to 0.98.8 | After an advance invoice, later payments or the final invoice could change the tax of the advance, even in the previous year. Only cons with several tax rates are affected. | Compare the VAT of periods with advance invoices with what you filed. After the update the app shows the corrected figures. |
| up to 0.98.8 | Bank matching could suggest outgoing transactions as payments if the file stated debit and credit in a separate column. It was removed in 0.98.9. | Compare matched payments with your account |
| up to 0.98.8 | If a required detail consisted only of invisible characters, an invoice was still created. For the tax exemption reason and for items this also applied to emojis. | Invoices with an empty name, reason or item |
| up to 0.98.8 | The DATEV file could be downloaded even if the bank account was also entered as an income or expense account. | Check the account numbers under “Profit & loss” and create the file again if needed |
| up to 0.98.8 | With rare tax rates with decimals, the tax was one cent off at an exact half cent. 7% and 19% were not affected. | Invoices with unusual rates |
| up to 0.98.8 | An emptied payment day field counted as “today”. | Payment days shortly after the turn of the year |
| up to 0.98.6 | When an admin changed the price list, a room type or a rate, the app redistributed payments already recorded across the tax rates, even in past years. The amount of the registration stayed the same. Only cons with several tax rates are affected. | Compare the VAT of earlier periods with what you filed if you changed prices after the first payments. The app no longer knows which prices applied to these registrations at the time |
| up to 0.98.6 | An advance invoice with your own items could show a different tax than “Profit & loss” for the same payment. | Compare the tax on advance invoices with your own items with the report |
| up to 0.98.6 | Bank matching evaluated only one status column. If the file had several, reversed or pending transactions could be ticked as matching. A foreign currency next to the amount went unnoticed. | Compare matched payments with your account |
| up to 0.98.6 | The app created invoices without VAT or at 0% even if the reason was missing, and accepted tax rates up to 100%. | Invoices without tax from Germany and Austria, unusual rates |
| up to 0.98.6 | If “Country & law” said tax-exempt but the con had a tax, the app only showed a warning. “Profit & loss” did not show the contradiction. | Compare the tax status under “Country & law” with the invoice settings of each con |
| up to 0.98.6 | If a guest only changed their name or diet after a price increase, they were given the new price. | Amounts of registrations edited after a price change |
| up to 0.98.7 | If the invoice issuer had no account number, the invoice still announced a bank account and then only showed the name of the bank. | Open invoices if only the bank was entered there |
| up to 0.98.7 | The list of payment events in the export stated payment days in universal time (UTC). Payments recorded shortly after midnight appeared there on the day before, on New Year’s Day in the previous year. The payment list and the report were correct. | Compare payment events around the turn of the year with the payment list |
| 0.98.6 | Only the interface checked the notice before the first invoice. Automatic invoices could be created without confirmation. | Invoices created before the confirmation |
| up to 0.98.5 | When an admin changed the tax of a con, “Profit & loss” also recalculated earlier payments without an invoice, even in past years. | Compare the VAT of past years with what you filed |
| up to 0.98.5 | The same happened after an invoice was cancelled. A new invoice could change the tax of a past year without a notice. | Payments from past years whose invoice was cancelled or issued later |
| up to 0.98.5 | When a registration was cancelled and confirmed again, all instalments counted on the day of the first. Income could end up in the wrong year. | Re-confirmed registrations with instalments |
| up to 0.98.5 | The payment lists in the export gave only the first day for instalments. | Download the export again |
| up to 0.98.5 | Bank matching could suggest single outgoing or reversed transactions as payments received. | Compare matched payments with your account |
| up to 0.98.5 | Amount fields accepted typing errors. With the German interface, “0.125” became €125 and “12 34,56” became €1,234.56. | Unusually high payments and expenses |
| up to 0.98.5 | The same receipt could be entered twice if a name with an umlaut was capitalised differently. | Expenses with the same receipt number |
| up to 0.98.5 | A refund could be booked before the payment came in, or higher than the payment. | Refunds around the turn of the year |
| up to 0.98.5 | Names in non-Latin script appeared as question marks on the invoice. | Cancel and reissue affected invoices |
| up to 0.98.4 | USA: advance and final invoice together differed from the registration's tax by one or two cents. | Registrations with both invoices |
| up to 0.98.3 | With a manually set amount, the invoice used the general tax rate instead of the one for overnight or day guests. | Invoices with a fixed amount if you use separate rates |

Older fixes are in the [changelog](../CHANGELOG.en.md), those about amounts mainly under 0.87.0 and 0.90.0.

If you find a calculation error, please report it with version and example. The version is shown under **Settings › System** and, since 0.98.6, next to every invoice in the export.
