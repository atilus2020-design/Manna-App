# EFSA food-additive (re-)evaluations, the OFF EFSA fields, and the E171 case
Source: https://www.efsa.europa.eu/en/topics/topic/food-additive-re-evaluations  (redirects to https://www.efsa.europa.eu/en/topics/topic/food-additives ; "Last reviewed 30 November 2026")
Source: https://www.efsa.europa.eu/en/news/titanium-dioxide-e171-no-longer-considered-safe-when-used-food-additive
Source: https://eur-lex.europa.eu/eli/reg/2022/63/oj/eng
Source (live data): https://world.openfoodfacts.org/api/v2/taxonomy?tagtype=additives&tags=en:e250,en:e951,en:e171,en:e150d&lc=en
Retrieved: 2026-12-10

(All read through the FireCrawl scraper.)

## EFSA's role (topic page)
- EU additives are identified by E numbers; "more than 300 substances are authorised".
- EFSA gives **scientific advice**; the **European Commission and Member States decide** on approval and conditions of use. (EFSA is risk assessor, not regulator - cite the Commission regulation for a ban, EFSA for the science.)
- Three tasks: new additives/uses (Reg. (EC) 1331/2008); **re-evaluation of all additives permitted before 20 January 2009** (Reg. (EU) 257/2010); ad-hoc reviews.
- Re-evaluation progress: "more than 70% of the 315 food additives that were approved in the EU before 20 January 2009". Originally due 2020.
- Latest re-evaluations listed: E 962 salt of aspartame-acesulfame (2026), E 955 sucralose (2026), E 948/E 949. Latest follow-ups: E 153, E 472a-f, E 174.
- Follow-up triggers include: cannot derive an ADI; ADI lowered; **exposure may exceed the ADI for one or more population groups** (this is what OFF's overexposure field captures).
- Panel: FAF (Food Additives and Flavourings) since July 2018; before that ANS.
- Authorised list: Commission food additives database (https://ec.europa.eu/food/food-feed-portal/screen/food-additives/search). Framework: Reg. (EC) 1333/2008 (Union list in Annex II), Reg. (EU) 231/2012 (specifications).

## OFF taxonomy fields Manna's risk table uses (observed live)
`efsa_evaluation_overexposure_risk` (`en:high` / `en:moderate` / `en:no`), `efsa_evaluation_exposure_mean_greater_than_adi`, `efsa_evaluation_exposure_95th_greater_than_adi`, `efsa_evaluation_adi`, `efsa_evaluation_date`, `efsa_evaluation_url`, `anses_additives_of_interest`, `additives_classes`. Values are language maps (`{ "en": ... }`).
- E250 sodium nitrite: `en:high`; mean exposure > ADI for children, toddlers, infants; 95th percentile > ADI for all six groups; evaluation date 2017/06/15; ANSES of interest.
- E951 aspartame: `en:no`; ADI `40` (mg/kg bw/day); evaluation 2013-12-10, doi 10.2903/j.efsa.2013.3496.
- E150d: `en:no`, ADI `300`, ANSES of interest = yes (so Manna rule gives **Moderate**).
- **E171: no overexposure field; `efsa_evaluation_url` still points to the 2016 opinion (doi 10.2903/j.efsa.2016.4545).** The taxonomy does not know about the 2021 opinion or the ban. The curated override is the only thing that makes E171 "Extremely high".

## E171 titanium dioxide: the primary facts
EFSA news, **6 May 2021**:
- The FAF Panel "concluded that titanium dioxide can no longer be considered safe as a food additive"; "a critical element ... is that we could not exclude genotoxicity concerns". Absorption is low but particles "can accumulate in the body".
- No ADI can be established. E171 contains at most 50% nano-range particles (< 100 nm). First application of the 2018 nanotechnology guidance.
- FAQ: "Is EFSA banning titanium dioxide? No." Bans are for risk managers.
- Opinion: EFSA Journal 2021;19(5):6585, https://efsa.onlinelibrary.wiley.com/doi/10.2903/j.efsa.2021.6585

**Commission Regulation (EU) 2022/63 of 14 January 2022** (OJ L 11, 18.1.2022, pp. 1-5; "In force" on EUR-Lex):
- Amends Annexes II and III to Reg. (EC) 1333/2008 to remove the authorisation of E 171 in foods. Recital 12: "titanium dioxide (E 171) may no longer be used in foods."
- **Article 2 (transition):** "Until 7 August 2022, foods produced in accordance with the rules applicable before 7 February 2022 may continue to be placed on the market. After that date, they may remain on the market until their date of minimum durability or 'use by' date."
- Article 3: review within 3 years of whether to keep E 171 for the exclusive use as a colour in **medicinal products**.
- Article 4: in force on the 20th day after OJ publication (publication 18.1.2022 -> in force 7 February 2022, consistent with Art. 2).

## Rules Manna follows (from docs/02 and the agent file)
Extremely high = banned/revoked by EU or FDA (curated, cited) > High = `en:high` > Moderate = `en:moderate` or ANSES of interest > Low = `en:no` > otherwise Unknown. Unknown ranks above Low for the product summary. See examples/03 for a cited E171 entry.
