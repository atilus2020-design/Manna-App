// Required credits and notices for Open Food Facts data (see docs/01 §1).
// Database: ODbL. Contents: DbCL. Images: CC BY-SA.

export const OFF_SITE_URL = "https://world.openfoodfacts.org";

export const OFF_ATTRIBUTION = {
  text: "Product data from Open Food Facts, available under the Open Database License (ODbL).",
  shortText: "Data: Open Food Facts (ODbL)",
  linkText: "Open Food Facts",
  url: OFF_SITE_URL,
  licenseName: "ODbL",
  licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
  contentsLicense: { name: "DbCL", url: "https://opendatacommons.org/licenses/dbcl/1-0/" },
  imagesLicense: { name: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0/" },
} as const;

export const IMAGE_ATTRIBUTION_TEXT = "Product photo from Open Food Facts contributors (CC BY-SA).";

export const DATA_DISCLAIMER =
  "Open Food Facts is built by volunteers. Its data may be incomplete or out of date, " +
  "and comes with no assurance that it is accurate. Always check the label on the package.";

export const ALLERGEN_DISCLAIMER =
  "Allergen information may be missing or wrong. If you have an allergy, always read the ingredients and allergen list on the package.";

/** Link for adding or completing a product on Open Food Facts (used on the "not found" screen). */
export function offProductUrl(code: string): string {
  return `${OFF_SITE_URL}/product/${encodeURIComponent(code)}`;
}
