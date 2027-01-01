# Play Console — 14 In-App Products

**App:** Joss Paper AR (`app.josspaperar`)
**Where:** Play Console → Monetize → Products → One-time products
**Source:** SCRUM-292 comment 10978 · price shelf SCRUM-291 (US$1.80 / 1,000 ladder)
**Status (2026-12-29):** vc4 AAB uploaded to Internal testing; **all 14 one-time products created in Play Console** (Active, 176 regions, Digital content). Bank verification of the payments profile is still pending.
**Export:** `store-listing/one_time_products_after.csv` — accepted 2026-12-29, sha256 `ea0362bd1958f2e9ce7cc8e3d2e91d360fcdd62c53d918a8dce6888e3efc93f5`.

> Product IDs cannot be changed after creation — copy them exactly.
> Prices below are the **accepted Play Console USD prices** (2026-12-29). Play auto-rounded five from the agreed shelf: `credits_1000` $1.85→$1.89, `credits_3000` $5.50→$5.49, `credits_6000` $10.90→$10.99, `credits_10000` $18.00→$17.99, `offering_house` $2.98→$2.99. USER accepted the rounded prices. Default language **en-GB**.

## Play Console creation settings

| Field | Setting |
|---|---|
| Description | The specific en-GB descriptions in the tables below (all ≤200 chars) |
| Product state | **Active** for all 14 |
| Availability | **All 176 Play-supported regions**, `available` |
| Regional pricing | USD base price, Google Play auto-converts/rounds to local pricing patterns |
| Taxes | Google Play default tax handling (no manual VAT/GST added) |
| Tax category | **Digital app sales** for all 14 |
| Digital content vs service | **Digital content** on all 14 |
| Consumable | `credits_*` + `offering_*` = **Consumable** (repeat purchase); `decoration_*` = **Non-consumable** (permanent unlock) |

## Credit bundles — one-time consumable

| Product ID | Name | Price (USD, Play) | Consumable | Description (en-GB) |
|---|---|---:|---|---|
| `credits_1000` | 1,000 credits | $1.89 | Yes | Adds 1,000 credits to your Joss Paper AR wallet for offerings and photo edits. Digital item, delivered in the app after purchase. |
| `credits_3000` | 3,000 credits | $5.49 | Yes | Adds 3,000 credits to your Joss Paper AR wallet for offerings and photo edits. Digital item, delivered in the app after purchase. |
| `credits_6000` | 6,000 credits | $10.99 | Yes | Adds 6,000 credits to your Joss Paper AR wallet for offerings and photo edits. Digital item, delivered in the app after purchase. |
| `credits_10000` | 10,000 credits | $17.99 | Yes | Adds 10,000 credits to your Joss Paper AR wallet for offerings and photo edits. Digital item, delivered in the app after purchase. |

## Cash offerings

| Product ID | Name | Price (USD, Play) | Consumable | Description (en-GB) |
|---|---|---:|---|---|
| `offering_joss_paper_stack` | Joss Paper Stack | $0.99 | Yes | Joss Paper Stack offering for Joss Paper AR. Add it to your altar and make an offering after purchase. Digital item, delivered in the app. |
| `offering_gold_bar` | Gold Bar | $1.99 | Yes | Gold Bar offering for Joss Paper AR. Add it to your altar and make an offering after purchase. Digital item, delivered in the app. |
| `offering_smartphone` | Smartphone | $1.49 | Yes | Smartphone offering for Joss Paper AR. Add it to your altar and make an offering after purchase. Digital item, delivered in the app. |
| `offering_house` | House | $2.99 | Yes | House offering for Joss Paper AR. Add it to your altar and make an offering after purchase. Digital item, delivered in the app. |
| `offering_wealth_bundle` | Wealth Bundle | $2.99 | Yes | Wealth Bundle offering for Joss Paper AR. Add it to your altar and make an offering after purchase. Digital item, delivered in the app. |

## Cash decorations

| Product ID | Name | Price (USD, Play) | Consumable | Description (en-GB) |
|---|---|---:|---|---|
| `decoration_spring_couplets` | Spring Couplets | $0.99 | No | Spring Couplets decoration for your Joss Paper AR altar. Digital item, delivered in the app after purchase. |
| `decoration_zhong_kui` | Zhong Kui Print | $1.29 | No | Zhong Kui Print decoration for your Joss Paper AR altar. Digital item, delivered in the app after purchase. |
| `decoration_door_gods` | Door Gods | $1.49 | No | Door Gods decoration for your Joss Paper AR altar. Digital item, delivered in the app after purchase. |
| `decoration_lanterns` | Lanterns | $1.99 | No | Lanterns decoration for your Joss Paper AR altar. Digital item, delivered in the app after purchase. |
| `decoration_festive_set` | Festive Set | $3.99 | No | Festive Set decoration for your Joss Paper AR altar. Digital item, delivered in the app after purchase. |

## Checklist

- [x] Play Console → Release → Testing → Internal testing — vc4 AAB uploaded (2026-12-29)
- [x] Play finishes processing the release → Monetize → Products → One-time products unlocked
- [ ] Bank verification of the payments profile completes (SCRUM-292)
- [x] Create all 14 one-time products with the exact IDs, states, descriptions above
- [x] Confirm created IDs back on SCRUM-292

> ⚠️ Server-side note (2026-12-29): the merged `verify-play-purchase` currently only acknowledges purchases; it does not call `purchases.products.consume`. Follow-up card **t_6cbc641c** was opened to add consume for the consumable products before paid testing.
