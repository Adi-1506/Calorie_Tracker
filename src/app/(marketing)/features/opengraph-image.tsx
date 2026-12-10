import { OG_SIZE, ogImage } from "@/lib/site/og";

export const alt = "Kalo features for food logging, recipes and progress.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage({ eyebrow: "Features", title: "Search, scan, or cook it yourself.", subtitle: "Barcode scanner, recipes and targets that adapt." });
}
