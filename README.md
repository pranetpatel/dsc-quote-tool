# DSC Quote Tool

A small web app for alarm and CCTV installers. Fill in the job, search the DSC product catalogue, set quantities and prices, and download the quotation as a PDF in the same layout as the company's own fillable forms.

## What it does

- Two quote types, each filling its own form: **Burglar alarm** (2 pages: site details, then equipment and pricing) and **CCTV** (1 page).
- Search 288 DSC products by model or name (for example `HS2032`, `keypad`, `PG9914`), or browse by category and product family. Common non-DSC items (contacts, motions, sirens, cameras, NVRs, cable) are listed too, and any line you type yourself is offered in search next time.
- Quantity steppers, editable descriptions and prices, live subtotal, discount, labour, HST, deposit and balance.
- Detection boxes on the alarm form tick themselves as matching equipment is added.
- More lines than the form holds (14 on the alarm form, 6 on CCTV) spill onto extra equipment pages labelled "Page x of N".
- The PDF stays fillable unless "Lock the PDF" is ticked.
- Unit prices are remembered per item, and the price list can be exported to or imported from CSV. Drafts and saved quotes are kept too.

Everything runs in the browser. Nothing is sent to a server; prices and saved quotes live in the browser's local storage on that device.

## Prices

DSC does not publish prices, so the catalogue has none. Each price is typed the first time an item is used and remembered after that.

## Project layout

```
index.html            the page
app.js                search, quote lines, totals, saving
fill.js               fills the PDF forms (also runs in Node for tests)
catalog.js            DSC catalogue and common items
templates/alarm.pdf   blank burglar alarm form
templates/cctv.pdf    blank CCTV form
vendor/pdf-lib.min.js pdf-lib 1.17.1 (MIT)
```

## Run it locally

It's a static site, so any static server works:

```
npx serve .
```

## Deploy

Import the repository into Vercel as a project with no framework and no build command. The site is served as is.

## Catalogue source

Product models and names come from DSC's public product listing (dsc.com), December 2026. The PowerG range is listed with its 915 MHz (North America) PG9 models.
